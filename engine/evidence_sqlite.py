"""EvidenceStore on SQLite (WAL): rows, files and logical paths in one DB, original bytes content-addressed on disk (#339)."""
import hashlib
import json
import os
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

from engine.evidence import (EXTS, KINDS, _FILE_ID, Row, _open_private, _private_dirs, _safe, _write_all, kept_on_reparse,
                             client_lock)

SCHEMA = """
CREATE TABLE IF NOT EXISTS files (firm_id TEXT, client_id TEXT, digest TEXT, file_id TEXT NOT NULL, name TEXT, kind TEXT,
  blob TEXT NOT NULL, PRIMARY KEY (firm_id, client_id, digest));
CREATE TABLE IF NOT EXISTS rows (seq INTEGER PRIMARY KEY AUTOINCREMENT, firm_id TEXT NOT NULL, client_id TEXT NOT NULL,
  kind TEXT, fields TEXT, file_id TEXT, content_hash TEXT, locator TEXT, excerpt TEXT);
CREATE INDEX IF NOT EXISTS rows_by_client ON rows (firm_id, client_id, kind);
CREATE TABLE IF NOT EXISTS paths (firm_id TEXT, client_id TEXT, kind TEXT, path TEXT, file_id TEXT NOT NULL,
  PRIMARY KEY (firm_id, client_id, kind, path));
CREATE TABLE IF NOT EXISTS superseded (firm_id TEXT, client_id TEXT, file_id TEXT, path TEXT, by_file_id TEXT,
  PRIMARY KEY (firm_id, client_id, file_id, path));
CREATE TABLE IF NOT EXISTS manifests (firm_id TEXT, client_id TEXT, paths TEXT NOT NULL, PRIMARY KEY (firm_id, client_id));
"""
_COLS = "firm_id, client_id, kind, fields, file_id, content_hash, locator, excerpt"


class SqliteEvidenceStore:
    """Same contract as FileEvidenceStore. Every query names firm_id and client_id; originals live under
    <files>/<firm>/<client>/<sha256><ext>. Writes hold the client lock and one IMMEDIATE transaction."""

    def __init__(self, db, files=None):
        self.db = Path(db)
        self.files = Path(files) if files else self.db.with_name(self.db.name + ".files")
        _private_dirs(self.db.parent)
        # Switching to WAL can fail at once with "database is locked" rather than wait, so set-up is serialised.
        # The DB is created owner-only first; SQLite gives its -wal and -shm files the DB file's mode.
        # Never open and close a descriptor on a live DB: on POSIX that drops SQLite's locks for this process.
        with client_lock(self.files):
            try:
                os.close(_open_private(self.db, os.O_RDWR | os.O_EXCL))
            except FileExistsError:
                if os.name != "nt":
                    os.chmod(self.db, 0o600)
            with closing(self._connect()) as c:
                c.execute("PRAGMA journal_mode=WAL")
                c.executescript(SCHEMA)
                if "parser_version" not in {r[1] for r in c.execute("PRAGMA table_info(files)")}:  # DBs from before #348
                    c.execute("ALTER TABLE files ADD COLUMN parser_version TEXT")
                if "parsed_by" not in {r[1] for r in c.execute("PRAGMA table_info(rows)")}:  # DBs from before #450
                    c.execute("ALTER TABLE rows ADD COLUMN parsed_by TEXT")

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self.db, timeout=30, isolation_level=None)

    @contextmanager
    def _tx(self, firm_id, client_id):
        with self.lock(firm_id, client_id), closing(self._connect()) as c:
            c.execute("BEGIN IMMEDIATE")
            try:
                yield c
                c.execute("COMMIT")
            except BaseException:
                c.execute("ROLLBACK")
                raise

    def _dir(self, firm_id, client_id) -> Path:
        return self.files / _safe(firm_id) / _safe(client_id)

    def lock(self, firm_id, client_id):
        """The file adapter's cross-process, re-entrant client lock, so intake can hold it across calls."""
        return client_lock(self._dir(firm_id, client_id))

    def put_file(self, firm_id, client_id, path, kind, parse, logical_path=None, parser_version=None) -> str:
        if kind not in KINDS:
            raise ValueError(f"bad kind: {kind!r}")
        path = Path(path)
        data = path.read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        with self._tx(firm_id, client_id) as c:
            hit = c.execute("SELECT file_id, blob, parser_version FROM files WHERE firm_id=? AND client_id=? AND digest=?",
                            (firm_id, client_id, digest)).fetchone()
            ext = path.suffix.lower() if path.suffix.lower() in EXTS else ".bin"
            file_id, blob, was = hit or ("f-" + digest[:16], digest + ext, None)
            self._write_blob(self._dir(firm_id, client_id) / blob, data, digest)  # also heals a lost or cut original
            if not hit:
                c.execute("INSERT INTO files (firm_id, client_id, digest, file_id, name, kind, blob, parser_version)"
                          " VALUES (?,?,?,?,?,?,?,?)", (firm_id, client_id, digest, file_id, path.name, kind, blob, parser_version))
                self._insert(c, firm_id, client_id, kind, file_id, digest, parse(path), parser_version)
            elif parser_version is not None and was != parser_version:  # same bytes, new parser (#348): re-parse
                old = c.execute("SELECT seq, fields, parsed_by FROM rows WHERE firm_id=? AND client_id=? AND content_hash=?"
                                " AND kind=?", (firm_id, client_id, digest, kind)).fetchall()  # intake's rows stay (#450)
                c.executemany("DELETE FROM rows WHERE seq=?",
                              [(q,) for q, f, by in old if not kept_on_reparse(kind, json.loads(f), by)])
                self._insert(c, firm_id, client_id, kind, file_id, digest, parse(path), parser_version)
                c.execute("UPDATE files SET parser_version=? WHERE firm_id=? AND client_id=? AND digest=?",
                          (parser_version, firm_id, client_id, digest))
            if logical_path is not None:
                self._supersede(c, (firm_id, client_id, kind, logical_path), file_id)
            return file_id

    @staticmethod
    def _write_blob(blob: Path, data: bytes, digest: str) -> None:
        if blob.exists() and hashlib.sha256(blob.read_bytes()).hexdigest() == digest:
            return
        _private_dirs(blob.parent)
        part = blob.with_name(blob.name + ".part")
        fd = _open_private(part, os.O_WRONLY | os.O_TRUNC)
        try:
            _write_all(fd, data)
            os.fsync(fd)
        finally:
            os.close(fd)
        part.replace(blob)

    @staticmethod
    def _insert(c, firm_id, client_id, kind, file_id, digest, parsed, parsed_by=None) -> None:
        c.executemany(f"INSERT INTO rows ({_COLS}, parsed_by) VALUES (?,?,?,?,?,?,?,?,?)", [
            (firm_id, client_id, kind, json.dumps(f, ensure_ascii=False), file_id, digest, json.dumps(loc), ex[:200],
             parsed_by) for f, loc, ex in parsed])

    @staticmethod
    def _supersede(c, key, file_id) -> None:
        """Make `file_id` current for (kind, logical_path); the file current there before is superseded for that path."""
        firm_id, client_id, _, path = key
        old = c.execute("SELECT file_id FROM paths WHERE firm_id=? AND client_id=? AND kind=? AND path=?", key).fetchone()
        if old and old[0] == file_id:
            return
        if old:
            c.execute("INSERT OR REPLACE INTO superseded VALUES (?,?,?,?,?)", (firm_id, client_id, old[0], path, file_id))
        c.execute("DELETE FROM superseded WHERE firm_id=? AND client_id=? AND file_id=? AND path=?",
                  (firm_id, client_id, file_id, path))
        c.execute("INSERT OR REPLACE INTO paths VALUES (?,?,?,?,?)", (*key, file_id))

    def retire(self, firm_id, client_id, live) -> list[str]:
        """Retire every logical path the client's last manifest listed that `live` does not (#358), as the file
        adapter does: paths other writers own are kept, and with no manifest recorded yet only paths in the folders
        `live` uses go. A retired path is superseded by nothing, so rows(history=True) and open_file still serve it."""
        live = sorted(set(live))
        folders = tuple({p.split("/", 1)[0] + "/" for p in live})
        with self._tx(firm_id, client_id) as c:
            hit = c.execute("SELECT paths FROM manifests WHERE firm_id=? AND client_id=?", (firm_id, client_id)).fetchone()
            was = set(json.loads(hit[0])) if hit else None
            gone = [(k, p, f) for k, p, f in c.execute("SELECT kind, path, file_id FROM paths WHERE firm_id=? AND client_id=?",
                                                     (firm_id, client_id)).fetchall()
                    if p not in live and (p in was if was is not None else folders and p.startswith(folders))]
            for kind, path, file_id in gone:
                c.execute("DELETE FROM paths WHERE firm_id=? AND client_id=? AND kind=? AND path=?", (firm_id, client_id, kind, path))
                c.execute("INSERT OR REPLACE INTO superseded VALUES (?,?,?,?,NULL)", (firm_id, client_id, file_id, path))
            if was != set(live):
                c.execute("INSERT OR REPLACE INTO manifests VALUES (?,?,?)", (firm_id, client_id, json.dumps(live)))
            return sorted(p for _, p, _ in gone)

    @staticmethod
    def _file(c, firm_id, client_id, file_id) -> tuple[str, str]:
        if not _FILE_ID.match(file_id or ""):
            raise ValueError(f"bad file id: {file_id!r}")
        hit = c.execute("SELECT digest, blob FROM files WHERE firm_id=? AND client_id=? AND file_id=?",
                        (_safe(firm_id), _safe(client_id), file_id)).fetchone()
        if hit is None:
            raise KeyError(file_id)
        return hit

    def open_file(self, firm_id, client_id, file_id) -> bytes:
        with closing(self._connect()) as c:
            digest, blob = self._file(c, firm_id, client_id, file_id)
        path = self._dir(firm_id, client_id) / blob
        legacy = self.db.with_name(self.db.name + ".files") / _safe(firm_id) / _safe(client_id) / blob
        if not path.exists() and legacy.exists():  # intake wrote <db>.files even with COUNTERSIGN_FILES set (#339)
            path = legacy
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f"stored bytes do not match {file_id}")
        return data

    def reread(self, firm_id, client_id, file_id, kind, parsed) -> None:
        if kind not in KINDS:
            raise ValueError(f"bad kind: {kind!r}")
        with self._tx(firm_id, client_id) as c:
            digest, _ = self._file(c, firm_id, client_id, file_id)
            for seq, fields in c.execute("SELECT seq, fields FROM rows WHERE firm_id=? AND client_id=? AND file_id=?"
                                         " AND kind='file'", (firm_id, client_id, file_id)).fetchall():
                fields = json.dumps({**json.loads(fields), "status": "superseded"}, ensure_ascii=False)
                c.execute("UPDATE rows SET fields=? WHERE seq=?", (fields, seq))
            self._insert(c, firm_id, client_id, kind, file_id, digest, parsed)

    def rows(self, firm_id, client_id, kind=None, history=False) -> list[Row]:
        # one statement, one snapshot: `gone` = superseded at every path it was current for (an uncorrelated
        # subquery, so SQLite works it out once); history skips it
        gone = "0" if history else ("file_id IN (SELECT file_id FROM superseded WHERE firm_id=:f AND client_id=:c AND "
                                    "file_id NOT IN (SELECT file_id FROM paths WHERE firm_id=:f AND client_id=:c))")
        sql = f"SELECT {_COLS}, parsed_by, {gone} FROM rows WHERE firm_id=:f AND client_id=:c AND (:k IS NULL OR kind=:k)"
        with closing(self._connect()) as c:
            got = c.execute(sql + " ORDER BY seq", {"f": _safe(firm_id), "c": _safe(client_id), "k": kind}).fetchall()
        rows = ((Row(*x[:3], json.loads(x[3]), x[4], x[5], json.loads(x[6]), x[7]), by, gone) for *x, by, gone in got)
        # supersession hides a file's parser rows only: intake's reading of the same bytes stays (#471)
        return [r for r, by, gone in rows if not gone or kept_on_reparse(r.kind, r.fields, by)]

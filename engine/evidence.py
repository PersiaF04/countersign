"""EvidenceStore port and its file adapter. Every parsed row keeps firm, file id, content hash, locator and excerpt."""
import bisect
import errno
import hashlib
import json
import os
import re
import tempfile
import threading
import time
from contextlib import contextmanager
from dataclasses import asdict, dataclass
from datetime import date, timedelta
from email import message_from_bytes, policy
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Callable, Iterable, Protocol, Union

from engine.bank import pence, read_bank
from engine.vat import read_xlsx

if os.name == "nt":
    import msvcrt
else:
    import fcntl

KINDS = ("transaction", "document", "message", "file", "decision", "verification")  # file: stored but unread;
# verification: an HMRC CIS record (engine/cis_history.py); decision: reviewer
Locator = Union[int, str]  # CSV line number or page
Parsed = tuple[dict, Locator, str]  # (fields, locator, raw excerpt)
Parser = Callable[[Path], Iterable[Parsed]]
_ID = re.compile(r"^[A-Za-z0-9_-]+$")
_FILE_ID = re.compile(r"^f-[0-9a-f]{16}$")
EXTS = (".jpg", ".jpeg", ".png", ".pdf", ".heic", ".txt", ".csv")  # anything else is kept as .bin


@dataclass(frozen=True)
class Row:
    firm_id: str
    client_id: str
    kind: str
    fields: dict
    file_id: str
    content_hash: str
    locator: Locator
    excerpt: str


class EvidenceStore(Protocol):
    def put_file(self, firm_id: str, client_id: str, path, kind: str, parse: Parser, logical_path: str | None = None,
                 parser_version: str | None = None) -> str:
        """Same bytes are parsed once; given a `parser_version` (e.g. a bank mapping's id and hash, #348) that differs
        from the one stored with the file, its rows of `kind` are parsed again and replace the old ones."""

    def rows(self, firm_id: str, client_id: str, kind: str | None = None, history: bool = False) -> list[Row]: ...

    def retire(self, firm_id: str, client_id: str, live: Iterable[str]) -> list[str]: ...

    def open_file(self, firm_id: str, client_id: str, file_id: str) -> bytes: ...

    def reread(self, firm_id: str, client_id: str, file_id: str, kind: str, parsed: Iterable[Parsed]) -> None: ...


def _private_dirs(d: Path) -> None:
    """Create `d` and its missing parents owner-only (0700 whatever the umask). On Windows mode bits do
    nothing and the store relies on the ACLs it inherits (a user profile is private by default)."""
    missing = []
    while not d.exists():
        missing.append(d)
        d = d.parent
    for p in reversed(missing):
        p.mkdir(exist_ok=True)
        if os.name != "nt":
            os.chmod(p, 0o700)


def _open_private(path: Path, flags: int) -> int:
    """os.open with mode 0600, then fchmod too: the umask can only narrow it, and an older file may be 0644."""
    fd = os.open(path, flags | os.O_CREAT | getattr(os, "O_BINARY", 0), 0o600)
    if os.name != "nt":
        os.fchmod(fd, 0o600)
    return fd


def _whole_lines(f: Path) -> list[str]:
    """The non-empty lines of `f` that end in a newline: a last line still being appended is not read yet."""
    return [line.decode("utf-8") for line in f.read_bytes().split(b"\n")[:-1] if line.strip()]


def _write_all(fd: int, data: bytes) -> None:
    while data:
        data = data[os.write(fd, data):]


_held = threading.local()  # lock paths this thread holds, so nested store.lock() calls do not deadlock


def _os_lock(fd: int) -> None:
    """Block until this process holds byte 0 of the lock file (msvcrt's blocking mode gives up after 10 s)."""
    if os.name != "nt":
        return fcntl.flock(fd, fcntl.LOCK_EX)
    delay = 0.005
    while True:
        try:
            os.lseek(fd, 0, os.SEEK_SET)
            msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
            return
        except OSError as e:
            if e.errno not in (errno.EACCES, errno.EDEADLK):  # held by someone else; anything else is real
                raise
            time.sleep(delay)
            delay = min(delay * 2, 0.1)


@contextmanager
def client_lock(d: Path):
    """Exclusive, re-entrant lock on one client dir, held across processes on <d>/.lock.

    An OS lock (fcntl.flock / msvcrt.locking) rather than an O_CREAT|O_EXCL lock file: the OS drops it when
    the holder exits or crashes, so there is no stale-lock timeout that could hand a slow live writer's lock
    to a second writer. The file is never deleted, and records the holder's pid and start time.
    """
    _private_dirs(d)
    path = str(d / ".lock")
    held = _held.__dict__.setdefault("paths", set())
    if path in held:
        yield
        return
    fd = _open_private(Path(path), os.O_RDWR)  # a store we cannot write to fails here, not in a retry loop
    try:
        _os_lock(fd)
        os.lseek(fd, 1, os.SEEK_SET)  # byte 0 is the locked one; keep the note after it
        os.write(fd, f"{os.getpid()} {time.time():.0f}\n".encode())
        held.add(path)
        try:
            yield
        finally:
            held.discard(path)
            if os.name == "nt":
                os.lseek(fd, 0, os.SEEK_SET)
                msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(fd, fcntl.LOCK_UN)
    finally:
        os.close(fd)


def _atomic_write(path: Path, text: str) -> None:
    """Write to a unique temp file beside `path`, then rename, so readers never see a half file."""
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=path.name + ".", suffix=".part")
    with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)
        fh.flush()
        os.fsync(fh.fileno())  # durable before the rename, so the index is never published ahead of the rows
    Path(tmp).replace(path)
    if os.name != "nt":  # make the rename itself durable; Windows cannot open a directory to fsync it
        dfd = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(dfd)
        finally:
            os.close(dfd)


def kept_on_reparse(kind: str, fields: dict, parsed_by: str | None) -> bool:
    """Whether a parser_version re-parse of the same bytes keeps this row (#450): rows a versioned parse wrote
    (`parsed_by`, kept outside the fields) are always replaced; an unversioned row is kept only in the exact
    shape intake or email intake writes, so a legacy manifest row, whatever its columns, is still refreshed."""
    if parsed_by is not None:
        return False
    if kind in ("document", "file"):
        return (fields.get("channel") in ("telegram", "whatsapp", "email", "upload")  # intake, with or without doc_type
                and {"status", "filename"} <= fields.keys())
    return kind == "message" and fields.get("channel") == "email" and {"message_id", "route"} <= fields.keys()


def _safe(part: str) -> str:
    if not _ID.match(part or ""):
        raise ValueError(f"bad id: {part!r}")
    return part


class FileEvidenceStore:
    """JSONL rows, a hash index and the original bytes (files/<sha256><ext>) under root/<firm>/<client>/.

    Reads filter by firm at the port."""

    def __init__(self, root):
        self.root = Path(root)

    def _dir(self, firm_id: str, client_id: str) -> Path:
        return self.root / _safe(firm_id) / _safe(client_id)

    def put_file(self, firm_id, client_id, path, kind, parse, logical_path=None, parser_version=None) -> str:
        """Store a file and its rows; with `logical_path` (manifest path) it supersedes files stored there before (#297).
        A changed `parser_version` re-parses the stored file's rows of `kind` (#348)."""
        if kind not in KINDS:
            raise ValueError(f"bad kind: {kind!r}")
        path = Path(path)
        with self.lock(firm_id, client_id):
            d = self._dir(firm_id, client_id)
            pathless = {e["file_id"] for e in self._index(d).values() if "path" not in e and "paths" not in e}
            file_id = self._put_file(firm_id, client_id, path, kind, parse, parser_version)
            if logical_path is not None:
                self._supersede(d, file_id, kind, logical_path, adopt=file_id not in pathless)
            return file_id

    @staticmethod
    def _current(e: dict) -> list:
        """The logical paths `e` is current for, upgrading an entry that holds one `path` (#297) to `paths`."""
        if "path" in e:
            p, by = e.pop("path"), e.get("superseded_by")
            e["paths"] = [] if by else [p]
            if isinstance(by, str):
                e["superseded_by"] = {p: by}
        return e.get("paths", [])

    def _supersede(self, d: Path, file_id: str, kind: str, logical_path: str, adopt: bool) -> None:
        """Make `file_id` current for (kind, logical_path); whatever was current there is superseded for that path.

        Byte-identical files at two paths share one entry, current for both, until each path is revised (#323)."""
        index = self._index(d)
        before = json.dumps(index)
        legacy = [e for e in index.values() if "path" not in e and "paths" not in e and e.get("kind") == kind
                  and e["file_id"] != file_id and e.get("name") == logical_path.rsplit("/", 1)[-1]]  # pre-#297
        if adopt and len(legacy) == 1:  # a new file adopts one of unambiguous name; an unchanged old file adopts none
            legacy[0]["paths"] = [logical_path]
        for e in (e for e in index.values() if e.get("kind") == kind):
            paths = self._current(e)
            if e["file_id"] == file_id:
                if logical_path not in paths:
                    e["paths"] = paths + [logical_path]
                if logical_path in e.get("superseded_by", {}):  # revised, or back in the manifest (#358)
                    del e["superseded_by"][logical_path]
                    if not e["superseded_by"]:
                        del e["superseded_by"]
            elif logical_path in paths:
                paths.remove(logical_path)
                e.setdefault("superseded_by", {})[logical_path] = file_id
        if json.dumps(index) != before:
            self._save_index(d, index)

    def retire(self, firm_id, client_id, live) -> list[str]:
        """Retire every logical path the client's last manifest listed that `live` (its manifest now) does not (#358).

        The manifest's paths are kept in manifest.json beside the index, so paths other writers own (`xero/...`)
        are never retired; a store from before it falls back to paths in the folders `live` uses. A retired path is
        superseded by nothing (`superseded_by[path] = None`), so a file current at no other path drops out of
        rows() like a revised one; rows(history=True) and open_file still serve it for figures that cite it."""
        live = sorted(set(live))
        with self.lock(firm_id, client_id):
            d = self._dir(firm_id, client_id)
            index, mf, gone = self._index(d), d / "manifest.json", []
            folders = tuple({p.split("/", 1)[0] + "/" for p in live})
            was = set(json.loads(mf.read_text("utf-8"))) if mf.exists() else None
            for e in index.values():
                for p in [p for p in self._current(e) if p not in live
                          and (p in was if was is not None else folders and p.startswith(folders))]:
                    e["paths"].remove(p)
                    e.setdefault("superseded_by", {})[p] = None
                    gone.append(p)
            if gone:
                self._save_index(d, index)
            if was != set(live):
                _atomic_write(mf, json.dumps(live))
            return sorted(gone)

    def lock(self, firm_id, client_id):
        """Hold this client's write lock; every read-modify-write of index.json and rows.jsonl runs under it."""
        return client_lock(self._dir(firm_id, client_id))

    def _put_file(self, firm_id, client_id, path, kind, parse, version=None) -> str:
        data = path.read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        d = self._dir(firm_id, client_id)
        index = self._index(d)
        entry = index.get(digest)
        ext = path.suffix.lower() if path.suffix.lower() in EXTS else ".bin"
        known = (entry or {}).get("blob", "")
        blob = d / "files" / (known if re.fullmatch(digest + r"\.[a-z]+", known) else digest + ext)
        # Heal a missing (pre-#267 entry) or truncated original; write to a temp name, then rename.
        if not blob.exists() or hashlib.sha256(blob.read_bytes()).hexdigest() != digest:
            _private_dirs(blob.parent)
            part = blob.with_name(blob.name + ".part")  # fixed name is safe: written under the client lock
            fd = _open_private(part, os.O_WRONLY | os.O_TRUNC)
            try:
                _write_all(fd, data)
            finally:
                os.close(fd)
            part.replace(blob)
        file_id = (entry or {}).get("file_id") or "f-" + digest[:16]
        stale = entry and version is not None and entry.get("parser_version") != version
        if entry and not stale:
            if entry.get("blob") != blob.name:
                entry["blob"] = blob.name
                self._save_index(d, index)
            return file_id
        rows = [Row(firm_id, client_id, kind, fields, file_id, digest, loc, excerpt[:200])
                for fields, loc, excerpt in parse(path)]
        by = {"parsed_by": version} if version is not None else {}  # provenance, outside the fields (#450)
        text = "".join(json.dumps(asdict(r) | by, ensure_ascii=False) + "\n" for r in rows)
        if stale:  # the parser changed for the same bytes (#348): its rows of `kind` are replaced, intake's kept
            f = d / "rows.jsonl"
            kept = [ln for ln in (_whole_lines(f) if f.exists() else [])
                    if (r := json.loads(ln))["content_hash"] != digest or r["kind"] != kind
                    or kept_on_reparse(r["kind"], r["fields"], r.get("parsed_by"))]
            _atomic_write(f, "".join(ln + "\n" for ln in kept) + text)
        else:
            self._append_rows(d / "rows.jsonl", digest, text)
        index[digest] = {**(entry or {"file_id": file_id, "name": path.name, "kind": kind}), "rows": len(rows),
                         "blob": blob.name} | ({"parser_version": version} if version is not None else {})
        self._save_index(d, index)
        return file_id

    @staticmethod
    def _append_rows(f: Path, digest: str, text: str) -> None:
        """Append the rows of a not-yet-indexed file as whole lines, fsynced before the lock is released.

        Lock-free readers skip a last line with no newline (#291). If a crashed import left such a tail, or
        some rows of this same unindexed file, the file is rewritten without them, so a retry neither merges
        into a half line nor counts a row twice."""
        whole = f.exists() and f.read_bytes()[-1:] in (b"", b"\n")
        lines = _whole_lines(f) if f.exists() else []
        kept = [ln for ln in lines if json.loads(ln).get("content_hash") != digest]
        if f.exists() and (not whole or len(kept) != len(lines)):
            return _atomic_write(f, "".join(ln + "\n" for ln in kept) + text)
        fd = _open_private(f, os.O_WRONLY | os.O_APPEND)
        try:
            _write_all(fd, text.encode("utf-8"))
            os.fsync(fd)
        finally:
            os.close(fd)

    @staticmethod
    def _index(d: Path) -> dict:
        p = d / "index.json"
        return json.loads(p.read_text("utf-8")) if p.exists() else {}

    @staticmethod
    def _save_index(d: Path, index: dict) -> None:
        """Write to a temp file, then rename, so an interrupted write never leaves a half index."""
        _atomic_write(d / "index.json", json.dumps(index, indent=1))

    def _entry(self, firm_id, client_id, file_id) -> tuple[str, dict]:
        """The index entry of a file this firm owns: a row stamped with the firm must name it."""
        if not _FILE_ID.match(file_id or ""):
            raise ValueError(f"bad file id: {file_id!r}")
        hit = next(((h, e) for h, e in self._index(self._dir(firm_id, client_id)).items()
                    if e.get("file_id") == file_id), None)
        if hit is None or not any(r.file_id == file_id for r in self.rows(firm_id, client_id, history=True)):
            raise KeyError(file_id)
        return hit

    def open_file(self, firm_id, client_id, file_id) -> bytes:
        """The original bytes of a stored file, only for the firm whose rows name it."""
        digest, entry = self._entry(firm_id, client_id, file_id)
        blob = entry.get("blob", "")
        files = self._dir(firm_id, client_id) / "files"
        if not re.fullmatch(r"[0-9a-f]{64}\.[a-z]+", blob) or not blob.startswith(digest):
            raise ValueError(f"bad blob: {blob!r}")
        data = (files / blob).read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(f"stored bytes do not match {file_id}")
        return data

    def reread(self, firm_id, client_id, file_id, kind, parsed) -> None:
        """Append rows of `kind` for a stored file and mark its earlier unread `file` rows superseded."""
        if kind not in KINDS:
            raise ValueError(f"bad kind: {kind!r}")
        with self.lock(firm_id, client_id):
            digest, _ = self._entry(firm_id, client_id, file_id)
            f = self._dir(firm_id, client_id) / "rows.jsonl"
            old = [json.loads(line) for line in _whole_lines(f)]
            for r in old:
                if r["file_id"] == file_id and r["kind"] == "file" and r["firm_id"] == firm_id:
                    r["fields"] = {**r["fields"], "status": "superseded"}
            new = [asdict(Row(firm_id, client_id, kind, fields, file_id, digest, loc, excerpt[:200]))
                   for fields, loc, excerpt in parsed]
            _atomic_write(f, "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in old + new))

    def rows(self, firm_id, client_id, kind=None, history=False) -> list[Row]:
        f = self._dir(firm_id, client_id) / "rows.jsonl"
        if not f.exists():
            return []
        gone = set() if history else {e["file_id"] for e in self._index(f.parent).values()
                                       if e.get("superseded_by") and not e.get("paths")}
        out = [json.loads(line) for line in _whole_lines(f)]
        # supersession hides a file's parser rows only: intake's reading of the same bytes stays (#471)
        return [Row(**{k: v for k, v in r.items() if k != "parsed_by"}) for r in out
                if r["firm_id"] == firm_id and r["client_id"] == client_id and (kind is None or r["kind"] == kind)
                and (r["file_id"] not in gone or kept_on_reparse(r["kind"], r["fields"], r.get("parsed_by")))]


def parse_bank_csv(path) -> list[Parsed]:
    """Adapter over engine.bank.read_bank: locator is the CSV line number, excerpt the raw line."""
    path = Path(path).resolve()
    lines = path.read_text(encoding="cp1252").splitlines()
    out = []
    for r in read_bank(str(path)):
        n = r["source"]["row"]
        out.append(({k: v for k, v in r.items() if k != "source"}, n, lines[n - 1]))
    return out


def _iso(v: str) -> str:
    """An xlsx date cell: a day serial, dd/mm/yyyy or already ISO."""
    if v.isdigit():
        return (date(1899, 12, 30) + timedelta(days=int(v))).isoformat()
    return "-".join(reversed(v.split("/"))) if "/" in v else v[:10]


def parse_xlsx_rows(path, sheet: str, first_row: int, date_col: str, amounts: list, fields: dict | None = None) -> list[Parsed]:
    """One row per amount cell from `first_row` down to the first empty date cell; locator is Sheet!Cell."""
    cells, out, r = read_xlsx(str(Path(path).resolve()))[sheet], [], first_row
    while cells.get(f"{date_col}{r}"):
        extra = {k: cells.get(f"{c}{r}") for k, c in (fields or {}).items()}
        for col in amounts:
            if cells.get(f"{col}{r}"):
                f = {"date": _iso(cells[f"{date_col}{r}"]), "pence": pence(cells[f"{col}{r}"]), **extra}
                out.append((f, f"{sheet}!{col}{r}", " ".join(str(v) for v in f.values() if v is not None)))
        r += 1
    return out


def parse_bank_json(path) -> list[Parsed]:
    """Open Banking transactions: credits positive pence, debits negative; `reference` is TransactionReference when
    given. Locator: the file line of the TransactionId, pretty-printed or minified (#381); without an id, the line
    where the transaction object starts."""
    text = Path(path).read_text(encoding="utf-8")
    breaks = [m.start() for m in re.finditer("\n", text)]  # indexed once: a big statement stays linear
    line = lambda i: bisect.bisect_left(breaks, i) + 1  # noqa: E731
    at = {m[1]: line(m.start()) for m in re.finditer(r'"TransactionId"\s*:\s*"([^"]+)"', text)}
    starts, gap, dec = [], re.compile(r"[\s,]*"), json.JSONDecoder()
    if m := re.search(r'"Transaction"\s*:\s*\[', text):  # each object's start, read as the decoder reads it
        i = m.end()
        while (i := gap.match(text, i).end()) < len(text) and text[i] == "{":
            starts.append(line(i))
            i = dec.raw_decode(text, i)[1]
    out = []
    for n, t in enumerate(json.loads(text)["Data"]["Transaction"], start=1):
        p = pence(t["Amount"]["Amount"]) * (1 if t["CreditDebitIndicator"] == "Credit" else -1)
        f = {"date": t["BookingDateTime"][:10], "pence": p, "payee": t["TransactionInformation"]}
        if ref := (t.get("TransactionReference") or "").strip():
            f["reference"] = ref
        loc = at.get(t.get("TransactionId")) or (starts[n - 1] if n <= len(starts) else 1)
        out.append((f, loc, f"{f['date']} {f['payee']} {p / 100:.2f}"))
    return out


def parse_message(path, sender: str) -> list[Parsed]:
    """One message: an .eml (plain body, Date header, locator Message-ID) or a transcript dated by its file name."""
    path = Path(path)
    if path.suffix.lower() == ".eml":
        mail = message_from_bytes(path.read_bytes(), policy=policy.default)
        text, day = mail.get_body(("plain",)).get_content(), parsedate_to_datetime(mail["Date"]).date().isoformat()
        loc = mail["Message-ID"].strip("<>")
    else:
        text, day, loc = path.read_text(encoding="utf-8"), re.search(r"\d{4}-\d\d-\d\d", path.name)[0], 1
    return [({"from": sender, "date": day, "text": text}, loc, text.strip())]

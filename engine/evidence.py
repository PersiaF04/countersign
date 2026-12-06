"""EvidenceStore port and its file adapter. Every parsed row keeps firm, file id, content hash, locator and excerpt."""
import hashlib
import json
import re
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Callable, Iterable, Protocol, Union

from engine.bank import read_bank

KINDS = ("transaction", "document", "message", "file", "decision")  # file: stored but unread; decision: reviewer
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
    def put_file(self, firm_id: str, client_id: str, path, kind: str, parse: Parser) -> str: ...

    def rows(self, firm_id: str, client_id: str, kind: str | None = None) -> list[Row]: ...

    def open_file(self, firm_id: str, client_id: str, file_id: str) -> bytes: ...

    def reread(self, firm_id: str, client_id: str, file_id: str, kind: str, parsed: Iterable[Parsed]) -> None: ...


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

    def put_file(self, firm_id, client_id, path, kind, parse) -> str:
        if kind not in KINDS:
            raise ValueError(f"bad kind: {kind!r}")
        path = Path(path)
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
            blob.parent.mkdir(parents=True, exist_ok=True)
            part = blob.with_name(blob.name + ".part")
            part.write_bytes(data)
            part.replace(blob)
        if entry:
            if entry.get("blob") != blob.name:
                entry["blob"] = blob.name
                self._save_index(d, index)
            return entry["file_id"]
        file_id = "f-" + digest[:16]
        rows = [Row(firm_id, client_id, kind, fields, file_id, digest, loc, excerpt[:200])
                for fields, loc, excerpt in parse(path)]
        d.mkdir(parents=True, exist_ok=True)
        with (d / "rows.jsonl").open("a", encoding="utf-8", newline="\n") as fh:
            for r in rows:
                fh.write(json.dumps(asdict(r), ensure_ascii=False) + "\n")
        index[digest] = {"file_id": file_id, "name": path.name, "kind": kind, "rows": len(rows), "blob": blob.name}
        self._save_index(d, index)
        return file_id

    @staticmethod
    def _index(d: Path) -> dict:
        p = d / "index.json"
        return json.loads(p.read_text("utf-8")) if p.exists() else {}

    @staticmethod
    def _save_index(d: Path, index: dict) -> None:
        """Write to a temp file, then rename, so an interrupted write never leaves a half index."""
        tmp = d / "index.json.part"
        tmp.write_text(json.dumps(index, indent=1), "utf-8")
        tmp.replace(d / "index.json")

    def _entry(self, firm_id, client_id, file_id) -> tuple[str, dict]:
        """The index entry of a file this firm owns: a row stamped with the firm must name it."""
        if not _FILE_ID.match(file_id or ""):
            raise ValueError(f"bad file id: {file_id!r}")
        hit = next(((h, e) for h, e in self._index(self._dir(firm_id, client_id)).items()
                    if e.get("file_id") == file_id), None)
        if hit is None or not any(r.file_id == file_id for r in self.rows(firm_id, client_id)):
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
        digest, _ = self._entry(firm_id, client_id, file_id)
        f = self._dir(firm_id, client_id) / "rows.jsonl"
        old = [json.loads(line) for line in f.read_text("utf-8").splitlines() if line]
        for r in old:
            if r["file_id"] == file_id and r["kind"] == "file" and r["firm_id"] == firm_id:
                r["fields"] = {**r["fields"], "status": "superseded"}
        new = [asdict(Row(firm_id, client_id, kind, fields, file_id, digest, loc, excerpt[:200]))
               for fields, loc, excerpt in parsed]
        tmp = f.with_suffix(".tmp")
        tmp.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in old + new), "utf-8", newline="\n")
        tmp.replace(f)

    def rows(self, firm_id, client_id, kind=None) -> list[Row]:
        f = self._dir(firm_id, client_id) / "rows.jsonl"
        if not f.exists():
            return []
        out = [Row(**json.loads(line)) for line in f.read_text("utf-8").splitlines() if line]
        return [r for r in out if r.firm_id == firm_id and r.client_id == client_id
                and (kind is None or r.kind == kind)]


def parse_bank_csv(path) -> list[Parsed]:
    """Adapter over engine.bank.read_bank: locator is the CSV line number, excerpt the raw line."""
    path = Path(path).resolve()
    lines = path.read_text(encoding="cp1252").splitlines()
    out = []
    for r in read_bank(str(path)):
        n = r["source"]["row"]
        out.append(({k: v for k, v in r.items() if k != "source"}, n, lines[n - 1]))
    return out

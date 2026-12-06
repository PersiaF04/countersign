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


def _safe(part: str) -> str:
    if not _ID.match(part or ""):
        raise ValueError(f"bad id: {part!r}")
    return part


class FileEvidenceStore:
    """JSONL rows and a hash index under root/<firm>/<client>/. Reads filter by firm at the port."""

    def __init__(self, root):
        self.root = Path(root)

    def _dir(self, firm_id: str, client_id: str) -> Path:
        return self.root / _safe(firm_id) / _safe(client_id)

    def put_file(self, firm_id, client_id, path, kind, parse) -> str:
        if kind not in KINDS:
            raise ValueError(f"bad kind: {kind!r}")
        path = Path(path)
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        d = self._dir(firm_id, client_id)
        index_path = d / "index.json"
        index = json.loads(index_path.read_text("utf-8")) if index_path.exists() else {}
        if digest in index:
            return index[digest]["file_id"]
        file_id = "f-" + digest[:16]
        rows = [Row(firm_id, client_id, kind, fields, file_id, digest, loc, excerpt[:200])
                for fields, loc, excerpt in parse(path)]
        d.mkdir(parents=True, exist_ok=True)
        with (d / "rows.jsonl").open("a", encoding="utf-8", newline="\n") as fh:
            for r in rows:
                fh.write(json.dumps(asdict(r), ensure_ascii=False) + "\n")
        index[digest] = {"file_id": file_id, "name": path.name, "kind": kind, "rows": len(rows)}
        index_path.write_text(json.dumps(index, indent=1), "utf-8")
        return file_id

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

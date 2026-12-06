"""Drop new files in, no code change: classify by content, skip duplicates by hash, send the rest to a person."""
import hashlib
import re
from pathlib import Path

from engine.bank import read_bank
from engine.paths import PACK
from engine.sources import read_eml, read_ubl

CHAT_LINE = re.compile(r"^\[\d{2}/\d{2}/\d{4}, \d{2}:\d{2}:\d{2}\] [^:]+: ", re.M)
BANK_COLS = {"Transaction Date", "Balance"}
UNREADABLE = {b"\xff\xd8\xff": "photo (JPEG): no receipt reader yet", b"\x89PNG": "photo (PNG): no receipt reader yet",
              b"%PDF": "PDF: no reader for this document", b"OggS": "voice note: needs a transcript"}


def rel(path: Path) -> str:
    try:
        return path.resolve().relative_to(PACK).as_posix()
    except ValueError:
        return str(path)


def classify(path: Path, data: bytes) -> tuple[str | None, str]:
    """Return (kind, reason). kind is None when a person has to look."""
    for magic, reason in UNREADABLE.items():
        if data.startswith(magic):
            return None, reason
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("cp1252", errors="replace")
    head = text.lstrip()[:2000]
    first = head.splitlines()[0] if head else ""
    if BANK_COLS <= {c.strip() for c in first.split(",")}:
        return "bank_csv", ""
    if head.startswith("<?xml") or head.startswith("<"):
        return ("ubl_invoice", "") if "oasis:names:specification:ubl" in head else (None, "XML that is not a UBL invoice")
    if re.search(r"^Message-ID:", head, re.M | re.I) and re.search(r"^From:", head, re.M):
        return "email", ""
    if CHAT_LINE.search(head):
        return "whatsapp_chat", ""
    if head and "\x00" not in head:
        return "transcript", ""
    return None, "unknown or empty file"


def read(kind: str, path: Path) -> int:
    if kind == "bank_csv":
        return len(read_bank(str(path.resolve())))
    if kind == "ubl_invoice":
        return len(read_ubl(str(path.resolve()))["lines"])
    if kind == "email":
        return 1 if read_eml(str(path.resolve()))["message_id"] else 0
    text = path.read_text(encoding="utf-8-sig", errors="replace")
    return len(CHAT_LINE.findall(text)) if kind == "whatsapp_chat" else 1


def ingest(paths, seen: dict | None = None) -> dict:
    """Import files. `seen` maps sha256 -> first path; pass the same dict again to import twice."""
    seen = {} if seen is None else seen
    out = {"imported": [], "duplicates": [], "needs_person": []}
    for p in sorted((Path(x) for x in paths), key=lambda q: q.as_posix()):
        if not p.is_file():
            continue
        data, src = p.read_bytes(), rel(p)
        digest = hashlib.sha256(data).hexdigest()
        if digest in seen:
            out["duplicates"].append({"file": src, "reason": f"already imported: {seen[digest]}"})
            continue
        seen[digest] = src
        kind, reason = classify(p, data)
        if kind is None:
            out["needs_person"].append({"file": src, "reason": reason})
        else:
            out["imported"].append({"file": src, "kind": kind, "records": read(kind, p), "source": {"file": src}})
    return out


def this_week(client: str = "larkhall") -> dict:
    return ingest((PACK / "this-week" / client).rglob("*"))

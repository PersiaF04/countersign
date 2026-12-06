"""One receipt intake for every channel (#226): file -> EvidenceStore -> checked read -> matcher -> reviewer.

A file is stored once by content hash, whichever channel sends it. Only a good, fresh read becomes a
"document" row the matcher sees; a failed or replayed read (#169) is kept as an "unread" file and never
matches. Matches are proposals until a reviewer approves them, which writes a "received" decision row.
"""
import hashlib
import json
import re
import tempfile
from datetime import date, datetime, timezone
from pathlib import Path

from engine.catches.missing_receipts import WINDOW, missing_receipts

CHANNELS = ("telegram", "whatsapp", "email", "upload")


def _put(store, firm_id, client_id, data: bytes, name: str, kind: str, fields: dict) -> str:
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / (re.sub(r"[^\w.-]", "_", name)[:80] or "file")
        p.write_bytes(data)
        return store.put_file(firm_id, client_id, p, kind, lambda _p: [(fields, 1, name)])


def _good(read: dict) -> bool:
    pence = read.get("pence")
    return (read.get("ok") is True and not read.get("replayed") and isinstance(pence, int)
            and not isinstance(pence, bool) and pence > 0 and bool(str(read.get("supplier") or "").strip()))


def intake(store, firm_id, client_id, *, channel, file_bytes, filename, read) -> dict:
    """Store the file and, for a good read, its document row. Returns the stored file's id and status."""
    if channel not in CHANNELS:
        raise ValueError(f"bad channel: {channel!r}")
    good = _good(read)
    fields = {"channel": channel, "filename": filename, "status": "read" if good else "unread"}
    if good:
        fields.update(supplier=read["supplier"], pence=read["pence"], date=read.get("date"))
    file_id = _put(store, firm_id, client_id, file_bytes, filename, "document" if good else "file", fields)
    stored = next(r.fields for r in store.rows(firm_id, client_id) if r.file_id == file_id)
    return {"file_id": file_id, "status": stored["status"], "channel": stored["channel"]}


def _line_key(ln: dict) -> str:
    raw = json.dumps([ln["date"], ln["pence"], ln["payee"], ln.get("source")], sort_keys=True)
    return hashlib.sha256(raw.encode()).hexdigest()[:16]


def _gap(ln: dict, doc: dict) -> int:
    if doc["date"] is None:
        return WINDOW + 1
    return abs((date.fromisoformat(ln["date"]) - date.fromisoformat(doc["date"])).days)


def match_pending(store, firm_id, client_id, bank_rows: list[dict]) -> dict:
    """Proposed matches awaiting the reviewer, and the lines no document accounts for. Approved lines drop out."""
    done = {r.fields["line"] for r in store.rows(firm_id, client_id, "decision") if r.fields["status"] == "received"}
    docs = [{**{k: r.fields[k] for k in ("date", "pence", "supplier", "channel", "filename")},
             "file_id": r.file_id, "source": {"file_id": r.file_id, "row": r.locator}}
            for r in store.rows(firm_id, client_id, "document") if r.fields.get("status") == "read"]
    open_lines = [ln for ln in bank_rows if _line_key(ln) not in done]
    missing = missing_receipts(open_lines, docs)
    rest, proposals, used = list(missing), [], set()
    for ln in sorted(open_lines, key=lambda x: x["date"]):
        if ln in rest:
            rest.remove(ln)
            continue
        cands = [j for j, d in enumerate(docs) if j not in used and not missing_receipts([ln], [d])]
        if not cands:
            continue
        j = min(cands, key=lambda j: _gap(ln, docs[j]))
        used.add(j)
        proposals.append({"match_id": f"m-{_line_key(ln)}.{docs[j]['file_id']}", "status": "awaiting_reviewer",
                          "line": dict(ln), "document": docs[j]})
    return {"proposals": proposals, "missing": missing}


def approve(store, firm_id, client_id, match_id: str, reviewer: str) -> dict:
    """Record the reviewer's "received" decision for a proposed match."""
    m = re.fullmatch(r"m-([0-9a-f]{16})\.(f-[0-9a-f]{16})", match_id or "")
    if not m or not (reviewer or "").strip():
        raise ValueError("approve needs a proposed match_id and the reviewer's name")
    at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    fields = {"match_id": match_id, "line": m[1], "file_id": m[2], "status": "received", "by": reviewer, "at": at}
    data = json.dumps(fields, sort_keys=True).encode()
    _put(store, firm_id, client_id, data, f"decision-{match_id}.json", "decision", fields)
    return fields

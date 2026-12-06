"""One receipt intake for every channel (#226): file -> EvidenceStore -> checked read -> matcher -> reviewer.

A file is stored once by content hash, whichever channel sends it. Only a good, fresh read becomes a
"document" row the matcher sees; a failed or replayed read (#169) is kept as an "unread" file and never
matches until a later good read of the same bytes upgrades it. Matches are proposals until a reviewer
approves them, which writes a "received" decision row.
"""
import hashlib
import json
import re
import tempfile
from contextlib import nullcontext
from datetime import date, datetime, timezone
from pathlib import Path

from engine.catches.missing_receipts import match_pairs

CHANNELS = ("telegram", "whatsapp", "email", "upload")


def _put(store, firm_id, client_id, data: bytes, name: str, kind: str, fields: dict) -> str:
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / (re.sub(r"[^\w.-]", "_", name)[:80] or "file")
        p.write_bytes(data)
        return store.put_file(firm_id, client_id, p, kind, lambda _p: [(fields, 1, name)])


def _locked(store, firm_id, client_id):
    """The store's client write lock, so a check-then-write (upgrade, approve) is not raced by another writer."""
    return store.lock(firm_id, client_id) if hasattr(store, "lock") else nullcontext()


def _iso(d) -> bool:
    try:
        return d is None or date.fromisoformat(d).isoformat() == d
    except (TypeError, ValueError):
        return False


def _good(read: dict) -> bool:
    """A checked read: ok, not replayed, positive whole pence, a supplier, and an ISO date or none."""
    pence = read.get("pence")
    return (read.get("ok") is True and not read.get("replayed") and isinstance(pence, int)
            and not isinstance(pence, bool) and pence > 0 and bool(str(read.get("supplier") or "").strip())
            and _iso(read.get("date")))


def intake(store, firm_id, client_id, *, channel, file_bytes, filename, read, meta=None) -> dict:
    """Store the file and, for a good read, its document row. Returns the stored file's id and status.

    `meta` (e.g. sender, received_at) is kept on the row; it never overrides the fields intake sets."""
    if channel not in CHANNELS:
        raise ValueError(f"bad channel: {channel!r}")
    good = _good(read)
    fields = {**(meta or {}), "channel": channel, "doc_type": "receipt", "filename": filename,  # a purchase, never a sale
              "status": "read" if good else "unread", **({k: read.get(k) for k in ("supplier", "pence", "date")} if good else {})}
    with _locked(store, firm_id, client_id):
        file_id = _put(store, firm_id, client_id, file_bytes, filename, "document" if good else "file", fields)
        rows = [r for r in store.rows(firm_id, client_id) if r.file_id == file_id]
        ours = bool(rows) and all(r.kind == "file" and "status" in r.fields for r in rows)
        if good and ours:  # first read failed or was replayed: upgrade
            store.reread(firm_id, client_id, file_id, "document", [(fields, 1, filename)])
            rows = [r for r in store.rows(firm_id, client_id) if r.file_id == file_id]
    # Bytes a manifest import stored first keep their rows; intake reports them as "imported" and never rewrites them.
    stored = next((r for r in rows if r.kind == "document"), rows[0] if rows else None)
    if stored is None or "status" not in stored.fields:
        return {"file_id": file_id, "status": "imported", "channel": None}
    return {"file_id": file_id, "status": stored.fields["status"], "channel": stored.fields["channel"]}


def _line_key(ln: dict) -> str:
    raw = json.dumps([ln["date"], ln["pence"], ln["payee"], ln.get("source")], sort_keys=True)
    return hashlib.sha256(raw.encode()).hexdigest()[:16]


def _received(store, firm_id, client_id) -> list[dict]:
    return [r.fields for r in store.rows(firm_id, client_id, "decision") if r.fields["status"] == "received"]


def match_pending(store, firm_id, client_id, bank_rows: list[dict]) -> dict:
    """Proposed matches awaiting the reviewer, and the lines no document accounts for.

    Approved lines and their receipts drop out, so one receipt never covers a second payment."""
    received = _received(store, firm_id, client_id)
    done_lines, done_files = {d["line"] for d in received}, {d["file_id"] for d in received}
    docs = [{**{k: r.fields[k] for k in ("date", "pence", "supplier", "channel", "filename")},
             "file_id": r.file_id, "source": {"file_id": r.file_id, "row": r.locator}}
            for r in store.rows(firm_id, client_id, "document")
            if r.fields.get("status") == "read" and r.file_id not in done_files]
    open_lines = [ln for ln in bank_rows if _line_key(ln) not in done_lines]
    pairs = match_pairs(open_lines, docs)
    matched = {i for i, _ in pairs}
    proposals = [{"match_id": f"m-{_line_key(open_lines[i])}.{docs[j]['file_id']}", "status": "awaiting_reviewer",
                  "line": dict(open_lines[i]), "document": docs[j]} for i, j in sorted(pairs)]
    return {"proposals": proposals, "missing": [dict(ln) for i, ln in enumerate(open_lines) if i not in matched]}


def approve(store, firm_id, client_id, match_id: str, reviewer: str) -> dict:
    """Record the reviewer's "received" decision for a proposed match; approving twice returns the first."""
    m = re.fullmatch(r"m-([0-9a-f]{16})\.(f-[0-9a-f]{16})", match_id or "")
    if not m or not (reviewer or "").strip():
        raise ValueError("approve needs a proposed match_id and the reviewer's name")
    with _locked(store, firm_id, client_id):
        prior = next((d for d in _received(store, firm_id, client_id) if d["match_id"] == match_id), None)
        if prior:
            return prior
        at = datetime.now(timezone.utc).isoformat(timespec="seconds")
        fields = {"match_id": match_id, "line": m[1], "file_id": m[2], "status": "received", "by": reviewer, "at": at}
        data = json.dumps(fields, sort_keys=True).encode()
        _put(store, firm_id, client_id, data, f"decision-{match_id}.json", "decision", fields)
        return fields

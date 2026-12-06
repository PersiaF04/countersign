"""python -m engine.intake_cli: one file into the EvidenceStore through intake, printed as the POST /api/intake
response (#330, shapes in docs/api.md). The web route runs it. A match is only ever a proposal for the reviewer.

Exit 0 prints the response; exit 2 prints {"error"} for a bad request (unknown client, bad channel)."""
import argparse
import hashlib
import json
import os
import sys
from pathlib import Path

from engine.connectors.xero_map import XERO_ROOT
from engine.email_intake import INBOX, ingest, parse_eml, route
from engine.evidence import EXTS, FileEvidenceStore
from engine.evidence_sqlite import SqliteEvidenceStore
from engine.intake import CHANNELS, intake, match_pending
from engine.intake_replay import _reason
from engine.paths import sample_firm_root
from engine.run import _ledger, _synced, xero_links


def firm_clients(firm_dir: Path, firm_id: str) -> list[dict]:
    found = (json.loads(p.read_text(encoding="utf-8")) for p in sorted((firm_dir / "clients").glob("*/client.json")))
    return [c for c in found if c.get("firmId") == firm_id]


def _read(read: dict | None) -> dict:
    """The route's checked read in intake's terms; none is an unread file. intake checks the values."""
    if not read:
        return {"ok": False}
    return {"ok": True, "replayed": bool(read.get("replayed")), "pence": read.get("amount_pence"),
            "supplier": read.get("supplier"), "date": read.get("date")}


def _match(store, firm_id, client_id, file_id, xero=None) -> dict | None:
    """The engine's proposed bank line for this document, if the client's open payments out pair it with one.
    A `source: xero` client's bank lines are also read from `xero`, the store `xero sync` writes (#444); a synced
    line's source carries its Xero url, as catches do (#429)."""
    rows = store.rows(firm_id, client_id, "transaction") + (xero.rows(firm_id, client_id, "transaction") if xero else [])
    out = [{**ln, "pence": -ln["pence"]} for ln in _ledger(rows) if ln["pence"] < 0]
    p = next((p for p in match_pending(store, firm_id, client_id, out)["proposals"]
              if p["document"]["file_id"] == file_id), None)
    if not p:
        return None
    confidence, reason = _reason(p["line"], p["document"])
    return {"bank_line": xero_links(p["line"], _synced(rows)), "confidence": confidence, "reason": reason}


def xero_for(db=None, store=None):
    """The Xero sync's store beside intake's, as engine.run.xero_store: <db>.xero for --db, else <store>/.xero.
    None when no sync has written there yet, so a read never creates an empty store."""
    where = Path(db + XERO_ROOT) if db else Path(store) / XERO_ROOT if store else None
    if not (where and where.exists()):
        return None
    return SqliteEvidenceStore(where) if db else FileEvidenceStore(where)


def submit(store, firm_id, clients, *, channel, data, filename, client=None, read=None, meta=None, xero=None, envelope=()) -> dict:
    """`xero()` opens the Xero sync's store; it is read only for a `source: xero` client's bank lines."""
    if channel not in CHANNELS:
        raise ValueError(f"bad channel: {channel!r}")
    if client not in (None, INBOX, *(c["id"] for c in clients)):
        raise ValueError(f"unknown client: {client!r}")
    digest = hashlib.sha256(data).hexdigest()
    eml = filename.lower().endswith(".eml")
    cid = (route(parse_eml(data), firm_id, clients, envelope)[0] if eml else client) or INBOX
    duplicate = any(r.content_hash == digest for r in store.rows(firm_id, cid, history=True))
    if eml:  # the engine routes an email itself; its attachments are stored unread for a later read
        got = ingest(store, firm_id, clients, data, lambda _n, _d: {"ok": False}, envelope)
        file_id, kind = got["file_id"], "message"
        if got["duplicate"]:  # a redelivery (same Message-ID, other bytes) answers with the email first stored
            duplicate = True
            digest = next(r.content_hash for r in store.rows(firm_id, cid, "message") if r.file_id == file_id)
    else:
        got = intake(store, firm_id, cid, channel=channel, file_bytes=data, filename=filename, read=_read(read), meta=meta)
        file_id = got["file_id"]
        kind = {"read": "document", "unread": "file"}.get(got["status"]) or next(  # bytes a manifest imported keep their kind
            (r.kind for r in store.rows(firm_id, cid) if r.file_id == file_id), "file")
    synced = xero and any(c["id"] == cid and c.get("source") == "xero" for c in clients)
    match = _match(store, firm_id, cid, file_id, xero() if synced else None) if kind == "document" and cid != INBOX else None
    ext = Path(filename).suffix.lower()
    return {"id": file_id, "stored": {"hash": digest, "path": f"{firm_id}/{cid}/{digest}{ext if ext in EXTS else '.bin'}"},
            "duplicate": duplicate, "proposal": {"client": cid, "kind": kind, **({"match": match} if match else {})},
            "needs_review": True}


def main(argv=None) -> int:
    a = argparse.ArgumentParser(prog="python -m engine.intake_cli")
    a.add_argument("--firm", required=True)
    a.add_argument("--firm-dir", type=Path, default=sample_firm_root(), help="folder holding clients/<id>/client.json")
    a.add_argument("--db", help="SQLite store (COUNTERSIGN_DB); else --store")
    a.add_argument("--files", default=os.environ.get("COUNTERSIGN_FILES") or None,
                   help="originals folder for --db (default: $COUNTERSIGN_FILES, else <db>.files), as engine run uses (#339)")
    a.add_argument("--store", help="file store folder")
    a.add_argument("--file", required=True, type=Path)
    a.add_argument("--name", required=True, help="the sanitised original filename")
    a.add_argument("--channel", required=True)
    a.add_argument("--client")
    a.add_argument("--sender", default="")
    a.add_argument("--received-at", default="")
    a.add_argument("--read", help="the checked read as JSON")
    a.add_argument("--envelope-to", action="append", default=[], help="an SMTP envelope recipient (email routing, #567)")
    args = a.parse_args(argv)
    store = SqliteEvidenceStore(args.db, args.files) if args.db else FileEvidenceStore(args.store)
    try:
        out = submit(store, args.firm, firm_clients(args.firm_dir, args.firm), channel=args.channel,
                     data=args.file.read_bytes(), filename=args.name, client=args.client,
                     read=json.loads(args.read) if args.read else None,
                     meta={"sender": args.sender, "received_at": args.received_at},
                     xero=lambda: xero_for(args.db, args.store), envelope=tuple(args.envelope_to))
    except ValueError as e:
        print(json.dumps({"error": str(e)}))
        return 2
    print(json.dumps(out))
    return 0


if __name__ == "__main__":
    sys.exit(main())

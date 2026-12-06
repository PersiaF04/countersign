"""Nightly watch (#215, #312): run every client manifest and list the catches the reviewer has not been told about.
State is {"schemaVersion": 2, "catches": {"<client>:<catch id>": {"hash", "firstSeen", "batch", "raised", "delivered"}}}.
A catch is listed when it is new, when its figures or sources changed ("changed since <date>"), or when the batch
that carried it was never acknowledged ("not delivered <date>"). `watch_ack` marks a batch's catches delivered.
Only catches present in this run are kept, so a catch that disappears and later comes back counts as new again."""
import hashlib
import json
import sys
import tempfile
from datetime import date
from pathlib import Path

from engine.catches.rank import rank
from engine.run import load_manifest, run

SCHEMA_VERSION = 2
CASE_URL = "https://TEST_HOST/cases/{client}"  # placeholder base; set the deployed Countersign URL at import


def _pence(c: dict):
    return c.get("pence") if c.get("pence") is not None else (c.get("amount") or {}).get("pence")


def _gbp(c: dict) -> str | None:
    p = _pence(c)
    return None if p is None else f"{'-' if p < 0 else ''}£{abs(p) / 100:,.2f}"


def catch_hash(c: dict) -> str:
    """A stable hash of what the reviewer was told: the figure, deadline, severity and source refs (not excerpts)."""
    refs = sorted(json.dumps({k: v for k, v in s.items() if k != "excerpt"}, sort_keys=True) for s in c.get("sources") or [])
    body = {"pence": _pence(c), "deadline": c.get("deadline"), "severity": c.get("severity"), "sources": refs}
    return hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()[:16]


def _load(state_path: Path) -> dict:
    if not state_path.exists():
        return {}
    s = json.loads(state_path.read_text("utf-8"))
    if s.get("schemaVersion", 1) == 1:  # v1 marked catches seen when written: treat them as delivered, hash unknown
        return {k: {"hash": None, "firstSeen": d, "batch": None, "raised": d, "delivered": d} for k, d in s["seen"].items()}
    return s["catches"]


def _save(state_path: Path, catches: dict, batch: str | None) -> None:
    state_path.parent.mkdir(parents=True, exist_ok=True)
    state_path.write_text(json.dumps({"schemaVersion": SCHEMA_VERSION, "batch": batch, "catches": catches}, indent=1), "utf-8")


def watch(clients, state_file, out, today: date | None = None, root=None, case_url=CASE_URL) -> list[dict]:
    """Write <out>/new_catches.json (catches to raise, ranked, each with `key`, `batch` and `note`) and the state."""
    today = today or date.today()
    state_path, day = Path(state_file), today.isoformat()
    prev = _load(state_path)
    found = []
    for d in sorted(p.parent for p in Path(clients).glob("*/client.json")):
        m = load_manifest(d)
        with tempfile.TemporaryDirectory(prefix="watch-") as tmp:
            run(d, Path(tmp) / "out", Path(tmp) / "store", root=root, today=today)
            catches = json.loads((Path(tmp) / "out" / m["id"] / "catches.json").read_text("utf-8"))
        found += [(m, c, f"{m['id']}:{c['id']}") for c in catches]
    # Catches sharing an id (two messages making the same claim) are one delivery unit with one hash over them all.
    group = {}
    for _, c, key in found:
        group.setdefault(key, []).append(catch_hash(c))
    hashes = {k: v[0] if len(v) == 1 else hashlib.sha256("".join(sorted(v)).encode()).hexdigest()[:16] for k, v in group.items()}
    batch = f"{day}-{hashlib.sha256(json.dumps(sorted(hashes.items())).encode()).hexdigest()[:8]}"
    current, fresh, notes = {}, [], {}
    for m, c, key in found:
        if key not in current:  # decide once per key; every catch under a raised key is listed
            h, p = hashes[key], prev.get(key)
            if p and p["hash"] is None:  # migrated from v1: adopt tonight's hash without re-raising
                p = {**p, "hash": h}
            if p and p["hash"] == h and p["delivered"]:
                current[key] = p
                continue
            notes[key] = None if not p else (f"changed since {p['delivered'] or p['raised']}" if p["hash"] != h
                                             else f"not delivered {p['raised']}")
            current[key] = {"hash": h, "firstSeen": p["firstSeen"] if p else day, "batch": batch, "raised": day, "delivered": None}
        if key not in notes:
            continue
        note = notes[key]
        fresh.append({**c, "client": m["id"], "clientName": m["name"], "gbp": _gbp(c), "url": case_url.format(client=m["id"]),
                      "firstSeen": current[key]["firstSeen"], "key": key, "batch": batch, "raised": day, "note": note})
    fresh = rank(fresh, today)
    Path(out).mkdir(parents=True, exist_ok=True)
    (Path(out) / "new_catches.json").write_text(json.dumps(fresh, indent=1), "utf-8")
    _save(state_path, current, batch)
    return fresh


def watch_ack(state_file, batch: str, ids, today: date | None = None) -> list[str]:
    """Mark the catches of `batch` named in `ids` delivered; return their keys. An unknown batch changes nothing."""
    state_path, day = Path(state_file), (today or date.today()).isoformat()
    catches = _load(state_path)
    if not any(e["batch"] == batch for e in catches.values()):
        print(f"warning: no pending catches in batch {batch!r}; ack ignored", file=sys.stderr)
        return []
    acked = [k for k in ids if k in catches and catches[k]["batch"] == batch and not catches[k]["delivered"]]
    for k in acked:
        catches[k]["delivered"] = day
    _save(state_path, catches, json.loads(state_path.read_text("utf-8")).get("batch"))
    return acked

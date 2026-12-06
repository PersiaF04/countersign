"""Nightly watch (#215, #312): run every client manifest and list the catches the reviewer has not been told about.
State is {"schemaVersion": 2, "catches": {"<client>:<catch id>": {"hash", "firstSeen", "batch", "raised", "delivered"}}}.
A catch is listed when it is new, when its figures or sources changed ("changed since <date>"), or when the batch
that carried it was never acknowledged ("not delivered <date>"). `watch_ack` marks a batch's catches delivered.
Only catches present in this run are kept, so a catch that disappears and later comes back counts as new again.
A client whose run fails (#362) is listed in <out>/watch_failures.json with the reason; its earlier state is kept
untouched and every other client's catches are still published.
Each client runs on a temp store unless `store` (--store) or $COUNTERSIGN_DB names a lasting one (engine.run.evidence_store);
a `source: xero` client needs the --store its `xero sync` wrote to, or it fails as having no synced rows (#429)."""
import hashlib
import json
import os
import sys
import tempfile
from datetime import date
from pathlib import Path

from engine.catches.rank import rank
from engine.run import load_manifest, run

SCHEMA_VERSION = 2
CASE_URL = "https://TEST_HOST/client/{client}"  # the client page (cases are per check); set the deployed base at import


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


def _client_id(d: Path) -> str:
    """The manifest's id when it still parses to a non-empty string, else the folder name (clients/<id>/)."""
    try:
        cid = json.loads((d / "client.json").read_text("utf-8"))["id"]
    except Exception:
        cid = None
    return cid if isinstance(cid, str) and cid else d.name


RESERVED = {"cases"}  # folders in --out shared by every client
PUBLISHED = ".published.json"  # the files the watch wrote for a client last time


def _put(path: Path, data: bytes) -> None:
    """Write `path` whole or not at all: a reader never sees half a file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    tmp.write_bytes(data)
    os.replace(tmp, path)


def publish(run_out: Path, out: Path, m: dict) -> None:
    """Copy one client's run output into `out`, where the web app reads a real firm's engine output (#531):
    <out>/<client>/*.json (catches, per-check results, tax pot), its receipts chase and that chase's entry in
    <out>/cases/index.json. Payloads go first and the manifest last, each replaced atomically, so the manifest never
    names a file that isn't there. A file the watch published last night and not tonight is removed; anything else in
    the folder (`engine payments`' report, a reviewer's file) is never touched. A chase a reviewer built under the same
    id (another file) wins, as in engine.run.write_chase."""
    cid, mine = m["id"], out / m["id"]
    if cid in RESERVED or cid.startswith("."):
        raise ValueError(f"client id {cid!r} names a shared output folder; rename the client")
    new = {f.name: f.read_bytes() for f in (run_out / cid).glob("*.json")}
    ledger = mine / PUBLISHED
    before = set(json.loads(ledger.read_text("utf-8"))) if ledger.is_file() else set()
    for name, data in new.items():
        _put(mine / name, data)
    for name in sorted(before - set(new)):
        (mine / name).unlink(missing_ok=True)
    _put(ledger, json.dumps(sorted(new)).encode("utf-8"))
    idx, chase_id = out / "cases" / "index.json", f"{cid}-receipts-chase"
    man = json.loads(idx.read_text("utf-8")) if idx.is_file() else {"schemaVersion": 1, "cases": []}
    ran = run_out / "cases" / "index.json"
    entry = next((c for c in json.loads(ran.read_text("utf-8"))["cases"] if c["id"] == chase_id), None) if ran.is_file() else None
    owned = f"../missing-receipts-{cid}.json"
    if any(c["id"] == chase_id and c["file"] != owned for c in man["cases"]):
        entry = None  # a reviewer's chase holds the id: leave it and write no payload
    elif entry:
        _put(out / owned.removeprefix("../"), (run_out / owned.removeprefix("../")).read_bytes())
    keep = [c for c in man["cases"] if not (c["id"] == chase_id and c["file"] == owned)]
    body = json.dumps({**man, "cases": keep + ([entry] if entry else [])}, indent=1, ensure_ascii=False)
    _put(idx, (body + "\n").encode("utf-8"))
    if not entry and not any(c["id"] == chase_id for c in keep):
        (out / owned.removeprefix("../")).unlink(missing_ok=True)


def watch(clients, state_file, out, today: date | None = None, root=None, case_url=CASE_URL, store=None) -> list[dict]:
    """Write <out>/new_catches.json (catches to raise, ranked, each with `key`, `batch` and `note`) and the state."""
    today = today or date.today()
    state_path, day = Path(state_file), today.isoformat()
    prev = _load(state_path)
    found, failed = [], []
    for d in sorted(p.parent for p in Path(clients).glob("*/client.json")):
        try:
            m = load_manifest(d)
            with tempfile.TemporaryDirectory(prefix="watch-") as tmp:
                scratch = None if os.environ.get("COUNTERSIGN_DB") else Path(tmp) / "store"  # None: the DB store
                run(d, Path(tmp) / "out", store or scratch, root=root, today=today)
                catches = json.loads((Path(tmp) / "out" / m["id"] / "catches.json").read_text("utf-8"))
                who = {"client": m["id"], "clientName": str(m["name"]), "url": case_url.format(client=m["id"])}
                # everything a catch needs is prepared here, so a malformed catch fails only its own client
                mine = [(who, {**c, "gbp": _gbp(c)}, f"{m['id']}:{c['id']}", catch_hash(c)) for c in catches]
                publish(Path(tmp) / "out", Path(out), m)  # what the web reads (#531), only for a run that succeeded
        except Exception as e:  # one broken client must not hold back the others' catches
            failed.append({"client": _client_id(d), "dir": d.name, "error": f"{type(e).__name__}: {e}"})
            print(f"warning: watch skipped client {failed[-1]['client']!r}: {failed[-1]['error']}", file=sys.stderr)
            continue
        found += mine
    batch = f"{day}-{hashlib.sha256(json.dumps(sorted([k, h] for _, _, k, h in found)).encode()).hexdigest()[:8]}"
    held = tuple(f"{f['client']}:" for f in failed)  # a failed client's catches are unknown tonight: keep its state
    current, fresh = {k: v for k, v in prev.items() if held and k.startswith(held)}, []
    for who, c, key, h in found:
        p = prev.get(key)
        if p and p["hash"] is None:  # migrated from v1: adopt tonight's hash without re-raising
            p = {**p, "hash": h}
        if p and p["hash"] == h and p["delivered"]:
            current[key] = p
            continue
        note = None if not p else (f"changed since {p['delivered'] or p['raised']}" if p["hash"] != h
                                   else f"not delivered {p['raised']}")
        current[key] = {"hash": h, "firstSeen": p["firstSeen"] if p else day, "batch": batch, "raised": day, "delivered": None}
        fresh.append({**c, **who, "firstSeen": current[key]["firstSeen"], "key": key, "batch": batch, "raised": day, "note": note})
    fresh = rank(fresh, today)
    Path(out).mkdir(parents=True, exist_ok=True)
    (Path(out) / "new_catches.json").write_text(json.dumps(fresh, indent=1), "utf-8")
    (Path(out) / "watch_failures.json").write_text(json.dumps(failed, indent=1), "utf-8")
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

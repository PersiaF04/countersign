"""Nightly watch (#215): run every client manifest and list only the catches the last run had not seen.
State is {"schemaVersion": 1, "seen": {"<client>:<catch id>": "<first-seen date>"}}. Only catches present in
this run are kept, so a catch that disappears and later comes back counts as new again."""
import json
import tempfile
from datetime import date
from pathlib import Path

from engine.bank import PACK
from engine.catches.rank import rank
from engine.run import load_manifest, run

SCHEMA_VERSION = 1
CASE_URL = "https://TEST_HOST/cases/{client}"  # placeholder base; set the deployed Countersign URL at import


def _gbp(c: dict) -> str | None:
    p = c.get("pence") if c.get("pence") is not None else (c.get("amount") or {}).get("pence")
    return None if p is None else f"{'-' if p < 0 else ''}£{abs(p) / 100:,.2f}"


def watch(clients, state_file, out, today: date | None = None, pack=PACK, case_url=CASE_URL) -> list[dict]:
    """Write <out>/new_catches.json (unseen catches, ranked) and the updated state; return the new catches."""
    today = today or date.today()
    state_path = Path(state_file)
    seen = json.loads(state_path.read_text("utf-8"))["seen"] if state_path.exists() else {}
    current, fresh = {}, []
    for d in sorted(p.parent for p in Path(clients).glob("*/client.json")):
        m = load_manifest(d)
        with tempfile.TemporaryDirectory(prefix="watch-") as tmp:
            run(d, Path(tmp) / "out", Path(tmp) / "store", pack=pack, today=today)
            catches = json.loads((Path(tmp) / "out" / m["id"] / "catches.json").read_text("utf-8"))
        for c in catches:
            key = f"{m['id']}:{c['id']}"
            current[key] = seen.get(key, today.isoformat())
            if key not in seen:
                fresh.append({**c, "client": m["id"], "clientName": m["name"], "gbp": _gbp(c),
                              "url": case_url.format(client=m["id"]), "firstSeen": today.isoformat()})
    fresh = rank(fresh, today)
    Path(out).mkdir(parents=True, exist_ok=True)
    (Path(out) / "new_catches.json").write_text(json.dumps(fresh, indent=1), "utf-8")
    state_path.parent.mkdir(parents=True, exist_ok=True)
    state_path.write_text(json.dumps({"schemaVersion": SCHEMA_VERSION, "seen": current}, indent=1), "utf-8")
    return fresh

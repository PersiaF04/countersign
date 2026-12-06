"""Run a client's checks from its manifest. Run: python -m engine run --client <dir> [--out <dir>] [--store <dir>]"""
import argparse
import json
import tempfile
from datetime import date
from pathlib import Path

from engine.bank import PACK
from engine.evidence import FileEvidenceStore, Row, parse_bank_csv
from engine.forecast import simulate

SCHEMA_VERSION = 1
PARSERS = {"bank_csv": parse_bank_csv}


def cash_forecast(rows: list[Row], params: dict) -> dict:
    """Daily balance to `end` with and without the deal; lowest point and the closing balance, with sources."""
    bank_rows = [r for r in rows if r.kind == "transaction"]
    bank = [r.fields for r in bank_rows]
    p = dict(params, start=date.fromisoformat(params["start"]), end=date.fromisoformat(params["end"]))
    dates, base = simulate(**p, rows=bank, with_deal=False)
    _, deal = simulate(**p, rows=bank)
    i = deal.index(min(deal))
    last = bank_rows[-1]
    return {
        "close": {"pence": last.fields["balance"], "date": last.fields["date"],
                  "source": {"file_id": last.file_id, "row": last.locator, "excerpt": last.excerpt}},
        "low_with_deal": {"pence": deal[i], "date": dates[i]},
        "low_without_deal": {"pence": min(base)},
        "series": {"dates": dates, "without_deal": base, "with_deal": deal},
    }


CHECKS = {"cash_forecast": cash_forecast}


def load_manifest(client_dir) -> dict:
    p = Path(client_dir) / "client.json"
    m = json.loads(p.read_text(encoding="utf-8"))
    if m.get("schemaVersion") != SCHEMA_VERSION:
        raise ValueError(f"{p}: schemaVersion {m.get('schemaVersion')!r}, expected {SCHEMA_VERSION}")
    return m


def run(client_dir, out=None, store_dir=None, pack=PACK) -> dict:
    """Load evidence into the store, run every check, write <out>/<client>/<check>.json when `out` is given."""
    m = load_manifest(client_dir)
    store = FileEvidenceStore(store_dir or tempfile.mkdtemp(prefix="evidence-"))
    for ev in m["evidence"]:
        store.put_file(m["firmId"], m["id"], Path(pack) / ev["path"], ev["kind"], PARSERS[ev["parser"]])
    rows = store.rows(m["firmId"], m["id"])
    results = {}
    for c in m["checks"]:
        result = {"client": m["id"], "check": c["check"], **CHECKS[c["check"]](rows, c.get("params", {}))}
        results[c["check"]] = result
        if out:
            d = Path(out) / m["id"]
            d.mkdir(parents=True, exist_ok=True)
            (d / f"{c['check']}.json").write_text(json.dumps(result, indent=1), "utf-8")
    return results


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(prog="python -m engine")
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run", help="run a client's checks from its client.json")
    r.add_argument("--client", required=True)
    r.add_argument("--out", default="out")
    r.add_argument("--store")
    a = ap.parse_args(argv)
    for name, res in run(a.client, a.out, a.store).items():
        print(f"{res['client']}/{name}: {Path(a.out) / res['client'] / (name + '.json')}")

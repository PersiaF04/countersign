"""Run a client's checks from its manifest. Run: python -m engine run --client <dir> [--out <dir>] [--store <dir>]
Nightly watch over every client: python -m engine watch --clients <dir> --state <file> [--out <dir>] [--store <dir>] [--today]
Acknowledge delivery: python -m engine watch-ack --state <file> (--batch <id> --ids <key>... | --ack <file>)"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import tempfile
from datetime import date
from email.utils import parsedate_to_datetime
from pathlib import Path

from engine.bank_profiles import parse_bank_csv_any, profile_version
from engine.catches.assistant_contradiction import assistant_contradictions
from engine.catches.bank_change import account_key, bank_change as bank_change_catch, mark_released
from engine.catches.cis_verification import cis_verification as cis_catch
from engine.catches.deposit_protection import deposit_protection as deposit_catch
from engine.catches.missing_receipts import _tokens, missing_alert, missing_receipts
from engine.catches.rank import rank
from engine.catches.tax_pot import RATES_2026_27, tax_pot as pot_rows
from engine.catches.vat_threshold import vat_threshold as vat_catch
from engine.cis_history import parse_cis_verifications
from engine.connectors.xero_map import XERO_ROOT, for_checks
from engine.deal_params import derive, parse_invoice_pdf, parse_ubl_lines
from engine.evidence import (EvidenceStore, FileEvidenceStore, Row, kept_on_reparse, parse_bank_csv, parse_bank_json,
                             parse_message, parse_xlsx_rows)
from engine.evidence_sqlite import SqliteEvidenceStore
from engine.forecast import simulate
from engine.paths import evidence_path, pack_root, tag_sources
from engine.sources import read_eml
from engine.suppliers import known_payees, read_pdf_bill

SCHEMA_VERSION = 1
BILL = ("id", "supplier", "due", "payable_pence", "sort_code", "account", "domain", "phone")


def parse_bill_pdf(path) -> list:
    """A supplier bill: payable amount, due date and the payee details it names (locator: page of the total)."""
    b = read_pdf_bill(Path(path).resolve().as_posix())  # an absolute path reads from where the manifest points
    return [({k: b[k] for k in BILL}, b["source"]["page"], b["source"].get("excerpt", ""))]


def parse_email(path) -> list:
    """An .eml as its sender sent it: From header, ISO date, subject and plain body (locator: Message-ID)."""
    m = read_eml(Path(path).resolve().as_posix())
    try:
        day = parsedate_to_datetime(m["date"]).date().isoformat()
    except (TypeError, ValueError):  # missing or malformed Date: still check what the email asks
        day = None
    return [({"from": m["from"], "date": day, "text": m["subject"] + "\n" + m["text"]}, m["message_id"].strip("<>"),
             m["text"].strip())]


PARSERS = {"bank_csv": parse_bank_csv, "bank_json": parse_bank_json, "xlsx_rows": parse_xlsx_rows, "message": parse_message,
           "ubl_lines": parse_ubl_lines, "invoice_pdf": parse_invoice_pdf, "bank_csv_any": parse_bank_csv_any,
           "bill_pdf": parse_bill_pdf, "email": parse_email, "cis_verifications": parse_cis_verifications}


def _src(r: Row) -> dict:
    return {"file_id": r.file_id, "row": r.locator, "excerpt": r.excerpt}


def xero_links(doc, synced: dict):
    """`doc` with each source citing a Xero-synced row ({file_id, row} in `synced`: (file_id, row) -> its Xero source)
    also carrying that record's {file: "xero/<id>", system: "xero", id, url}, as receipts_chase cites it (#429): the
    row's file_id points into <store>/.xero, which the web cannot open, so it opens `url` in Xero (web/lib/sourceLink.ts)."""
    if isinstance(doc, list):
        return [xero_links(v, synced) for v in doc]
    if not isinstance(doc, dict):
        return doc
    out = {k: xero_links(v, synced) for k, v in doc.items()}
    key = (doc.get("file_id"), doc.get("row"))
    x = synced.get(key) if isinstance(key[0], str) and isinstance(key[1], (str, int)) else None
    return {"file": f"xero/{x.get('id')}", **out, "system": "xero", "id": x.get("id"), "url": x.get("url")} if x else out


def _synced(rows: list[Row]) -> dict:
    return {(r.file_id, r.locator): r.fields["source"] for r in rows if (r.fields.get("source") or {}).get("system") == "xero"}


def _named_alike(a: str, b: str) -> bool:
    """Every word of one name is in the other: a partial overlap (Cleaning vs Catering) is not the same payee."""
    x, y = _tokens(a), _tokens(b)
    return bool(x and y) and (x <= y or y <= x)


def _norm(s) -> str:
    return " ".join(re.sub(r"[^\w]", " ", str(s or "").casefold()).split())


def _same_payment(a: tuple, b: tuple) -> int:
    """How surely manifest line `a` and Xero-synced line `b`, each (line, fields), are one payment (#473): 0 not,
    1 by payee name, 2 by the synced reference in the line's text. Date and pence must agree, and the references
    too when both carry one."""
    (ln, f), (sy, s) = a, b
    ref = _norm(s.get("reference"))
    if (ln["date"], ln["pence"]) != (sy["date"], sy["pence"]):
        return 0
    if f.get("reference") and ref and _norm(f["reference"]) != ref:
        return 0
    if ref and f" {ref} " in f" {_norm(ln['payee'] + ' ' + str(f.get('reference') or ''))} ":
        return 2
    if s.get("payee"):
        return int(_named_alike(ln["payee"], s["payee"]))
    return int(bool(s.get("type")) and _norm(ln["payee"]) == _norm(s["type"]))  # no contact: the exact type only


def _ledger(rows: list[Row]) -> list[dict]:
    """Bank lines as the catches take them: {date, pence (signed, in is positive), payee, source}.
    A bank CSV line has in/out and a description instead of pence and a payee. A payment both in the manifest's bank
    files and in the Xero sync (#473) is one line: the manifest's, citing both rows in `sources`. Reference matches
    pair first, then name matches; lines of one source are never merged with each other."""
    own, synced = [], []
    for r in (r for r in rows if r.kind == "transaction"):
        f = r.fields
        ln = {"date": f["date"], "pence": f.get("pence", f.get("in", 0) - f.get("out", 0)),
              "payee": f.get("payee") or f.get("description", ""), "source": _src(r)}
        (synced if (f.get("source") or {}).get("system") == "xero" else own).append((ln, f))
    left = list(synced)
    for need in (2, 1):
        for b in list(left):
            if a := next((a for a in own if "sources" not in a[0] and _same_payment(a, b) == need), None):
                a[0]["sources"] = [a[0]["source"], b[0]["source"]]
                if b[1].get("payee") and not _named_alike(a[0]["payee"], b[1]["payee"]):  # keep Xero's supplier name
                    a[0]["payee"] = f"{a[0]['payee']} / {b[1]['payee']}"  # for receipt matching
                left.remove(b)
    return [ln for ln, _ in own] + [ln for ln, _ in left]


def vat_threshold(rows: list[Row], params: dict) -> dict:
    """Sales invoices (document rows with pence, not bills) against the VAT threshold; work for customers outside
    the UK is not counted. A Xero bill (ACCPAY) or an intake receipt is a purchase, never turnover."""
    inv = [{"date": r.fields["date"], "pence": r.fields["pence"], "taxable_uk": r.fields.get("country", "UK") == "UK",
            "source": _src(r)} for r in rows
           if r.kind == "document" and "pence" in r.fields and r.fields.get("doc_type") not in ("bill", "receipt")
           and not kept_on_reparse(r.kind, r.fields, None)]  # an intake row from before doc_type is a receipt (#471)
    c = vat_catch(inv, **params)
    return {"catches": [c] if c else []}


def assistant_contradiction(rows: list[Row], params: dict) -> dict:
    msgs = [{**r.fields, "source": _src(r)} for r in rows if r.kind == "message"]
    return {"catches": assistant_contradictions(msgs, _ledger(rows), **params)}


def missing_receipts_check(rows: list[Row], params: dict) -> dict:
    """Money out with no receipt: documents carrying a supplier are the receipts (a bill_pdf row by its payable amount)."""
    out = [{**ln, "pence": -ln["pence"]} for ln in _ledger(rows) if ln["pence"] < 0]
    # a file intake read is one receipt: all its readings are one document (#471); a sheet or a Xero sync holds many
    one = {r.file_id for r in rows if r.kind == "document" and kept_on_reparse(r.kind, r.fields, None)}
    docs = [{"date": r.fields.get("date", r.fields.get("due")), "pence": r.fields.get("pence", r.fields.get("payable_pence")),
             "supplier": r.fields["supplier"].replace("_", " "), "source": _src(r),
             **({"one_of": r.file_id} if r.file_id in one else {})} for r in rows if r.kind == "document"
            and "supplier" in r.fields and r.fields.get("pence", r.fields.get("payable_pence")) is not None]
    p = dict(params)
    name = p.pop("name", "the client")
    missing = missing_receipts(out, docs, **p)
    c = missing_alert(missing, name=name)
    return {"missing": missing, "catches": [c] if c else []}


def receipts_chase(m: dict, missing: list[dict], paths: dict, today: date, synced: dict | None = None) -> dict | None:
    """missing-receipts-<client>.json (engine/CONTRACT.md, the receipts.json shape) from the missing_receipts check
    (#385): each payment out with no receipt is a `missing` item whose amount cites its bank rows by manifest path,
    or a Xero-synced row (`synced`: (file_id, row) -> its Xero source) as xero/<id> with its url. Nobody has asked
    for these yet, so items carry no `asked` or `intake`. None when nothing is missing."""
    from engine.payment_run import _cite

    def cite(s: dict) -> dict:
        if s.get("file_id") in paths:
            return _cite(paths[s["file_id"]], s["row"], s["excerpt"])
        x = (synced or {}).get((s.get("file_id"), s.get("row"))) or {}
        return {"file": f"xero/{x.get('id', s.get('file_id'))}", "system": "xero", "id": x.get("id"), "url": x.get("url"),
                "excerpt": s.get("excerpt")}
    items = [{"id": f"mr{n}", "supplier": ln["payee"], "date": ln["date"], "channel": "bank", "status": "missing",
              "receipt": None, "amount": {
                  "id": f"receipts.mr{n}", "label": f"{ln['payee']} {ln['date']}", "pence": ln["pence"],
                  "display": f"£{ln['pence'] / 100:,.2f}", "sources": [cite(s) for s in ln.get("sources", [ln["source"]])],
                  "how": "Money out with no receipt or invoice of the same amount, a date within 3 days and a matching supplier"}}
             for n, ln in enumerate(missing, start=1)]
    if not items:
        return None
    return {"client": m["id"], "name": m["name"], "contact": m.get("contact") or m["name"],
            "trigger": {"chat_line": f"{len(items)} payments with no receipt", "when": f"{today.isoformat()}T00:00:00",
                        "source": items[0]["amount"]["sources"][0]},
            "items": items, "missing": [i["amount"]["display"] for i in items],
            "checks": {"receipt_attached": [0, len(items)]}}


def write_chase(out: Path, m: dict, doc: dict | None) -> None:
    """<out>/missing-receipts-<client>.json and its `receipts-chase` entry in <out>/cases/index.json, so the Receipts
    tab and the desk show it (the web routes a client's chase as <client>-receipts-chase); both go when nothing is
    missing. A chase built from a reviewer's query under that id (receipts.json, receipts-jordan-lee.json) wins: the
    check then writes nothing. When <out> is the web app's data folder, web/lib/caseManifest.ts (the bundled imports)
    is regenerated with it."""
    case = {"id": f"{m['id']}-receipts-chase", "firmId": m["firmId"], "file": f"../missing-receipts-{m['id']}.json",
            "kind": "receipts-chase"}
    idx = out / "cases" / "index.json"
    man = json.loads(idx.read_text("utf-8")) if idx.is_file() else {"schemaVersion": 1, "cases": []}
    if any(c["id"] == case["id"] and c["file"] != case["file"] for c in man["cases"]):
        return
    f = out / case["file"].removeprefix("../")
    cases = [c for c in man["cases"] if c["id"] != case["id"]] + ([case] if doc else [])
    if doc:
        f.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", "utf-8", newline="\n")
    else:
        f.unlink(missing_ok=True)
    if cases != man["cases"]:
        idx.parent.mkdir(parents=True, exist_ok=True)
        rows = ",\n".join("    { " + json.dumps(c, ensure_ascii=False)[1:-1] + " }" for c in cases)
        idx.write_text(f'{{\n  "schemaVersion": {man["schemaVersion"]},\n  "cases": [\n{rows}\n  ]\n}}\n', "utf-8", newline="\n")
        if (gen := out.parent.parent / "scripts" / "case-manifest.mjs").is_file():  # out is web/public/data
            subprocess.run(["node", str(gen)], check=True)


SCHEMES = ("deposit protection", "dps", "tds", "mydeposits", "tenancy deposit scheme")


def deposit_protection(rows: list[Row], params: dict) -> dict:
    """Deposits in (bank lines naming a deposit, plus `deposits` given with their sources, e.g. from a tenancy
    agreement) against scheme payments out (bank lines naming a scheme, plus `protections`, e.g. certificates)."""
    led = _ledger(rows)
    dep = [{**ln, "sources": ln.get("sources", [ln["source"]])} for ln in led
           if ln["pence"] > 0 and "deposit" in ln["payee"].lower()]
    prot = [{**ln, "pence": -ln["pence"], "sources": ln.get("sources", [ln["source"]])} for ln in led
            if ln["pence"] < 0 and any(f" {s} " in f" {ln['payee'].lower()} " for s in SCHEMES)]
    p = {k: v for k, v in params.items() if k not in ("deposits", "protections")}
    return {"catches": deposit_catch(dep + params.get("deposits", []), prot + params.get("protections", []), **p)}


def cis_verification(rows: list[Row], params: dict) -> dict:
    """`invoices` ({invoice, gross, labour, sources}, from the invoice PDFs) against the bank credit naming each one."""
    led = [ln for ln in _ledger(rows) if ln["pence"] > 0]
    pays = []
    for inv in params["invoices"]:
        ln = next((ln for ln in led if inv["invoice"] in ln["payee"].split()), None)
        if ln:
            # dated by the bank credit, so dated `verifications` judge it at the status when it was paid (#372)
            pays.append({**inv, "date": ln["date"], "net": ln["pence"], "sources": inv["sources"] + [ln["source"]]})
    p = {k: v for k, v in params.items() if k != "invoices"}
    if hist := [r for r in rows if r.kind == "verification"]:  # the client's dated HMRC records (#437)
        p.setdefault("verifications", [r.fields for r in hist])
        p["verification_sources"] = p.get("verification_sources", []) + [_src(r) for r in hist]
    return {"catches": cis_catch(pays, **p)}


def bank_change(rows: list[Row], params: dict) -> dict:
    """Messages asking to pay new bank details, against the payees the client's bills name (as suppliers.py builds them)."""
    # An ingested forward (#421) is From the forwarder: judge it as its original sender's, as a pack email's quote is.
    msgs = [{**r.fields, "from": r.fields.get("original_from") or r.fields["from"], "source": _src(r)}
            for r in rows if r.kind == "message"]
    bills = [{**r.fields, "sources": [_src(r)]} for r in rows if r.kind == "document" and "payable_pence" in r.fields]
    # the client's own accounts (#470): the manifest's `accounts`, and any its bank statements' rows name
    own = list(params.get("own_accounts", [])) + [r.fields["account"] for r in rows if r.kind == "transaction"
                                                  and account_key(r.fields.get("account"))]
    catches = {}  # (id, invoice): a repeat about the same bill is the same catch, so keep the first
    for c in bank_change_catch(msgs, known_payees(bills), own):
        c = {k: v for k, v in c.items() if k not in ("sender_source", "invoice_source")}  # suppliers.py's, not output
        if (c["id"], c["invoice"]) not in catches:  # another bill from the same payee gets its own id
            ids = {x["id"] for x in catches.values()}
            catches[c["id"], c["invoice"]] = {**c, "id": f"{c['id']}:{c['invoice']}"} if c["id"] in ids else c
    return {"catches": mark_released(list(catches.values()), params.get("released", []))}


def releases(firm: Path) -> list[dict]:
    """Signed-in reviewers' decisions (#479), the JSON list /api/decisions appends `bank_change.released` to:
    $COUNTERSIGN_RELEASES, else <firm>/decisions/released.json; [] when there is none. run() passes a client's
    bank_change check only the decisions with its `client_id`."""
    p = Path(os.environ.get("COUNTERSIGN_RELEASES") or Path(firm) / "decisions" / "released.json")
    if not p.is_absolute():  # the web app runs from web/, the engine from the repo root: one path must name one file
        raise ValueError(f"COUNTERSIGN_RELEASES must be an absolute path, got {p}")
    return json.loads(p.read_text("utf-8")) if p.is_file() else []


def tax_pot(rows: list[Row], params: dict) -> dict:
    """Set-aside per payment in: money in from the evidence in the tax year, plus `payments` given with their
    sources. `not_income` payee substrings drop ledger lines that are not business income (a client's own
    transfer, #217): each is reported in `not_income` with its source, so nothing counted out is hidden."""
    start = params["tax_year_start"]
    end = f"{int(start[:4]) + 1}{start[4:]}"
    skip = [_norm(p) for p in params.get("not_income", [])]
    pays, excluded = [], []
    for ln in _ledger(rows):
        if ln["pence"] > 0 and start <= ln["date"] < end:
            (excluded if any(s in _norm(ln["payee"]) for s in skip) else pays).append(ln)
    out = pot_rows(pays + params.get("payments", []), expenses_pence=params.get("expenses_pence", 0),
                   rates={**RATES_2026_27, **params.get("rates", {})}, tax_year_start=start)
    result = {"rows": out, "pot_pence": out[-1]["pot_pence"] if out else 0, "catches": []}
    if excluded:
        result["not_income"] = excluded
    return result


def cash_forecast(rows: list[Row], params: dict) -> dict:
    """Daily balance to `end` with and without the deal; lowest point and the closing balance, with sources.
    The deal's cost, price and terms come from the evidence (engine.deal_params); `inputs` shows each with its rows."""
    bank_rows = [r for r in rows if r.kind == "transaction"]
    bank = [r.fields for r in bank_rows]
    if "balance" not in bank_rows[-1].fields:
        raise ValueError("cash_forecast needs bank balances: give a Xero client xero.openingBalancePence in client.json")
    p, inputs = derive(rows, params)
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
        "inputs": inputs,
    }


CHECKS = {"cash_forecast": cash_forecast, "vat_threshold": vat_threshold, "assistant_contradiction": assistant_contradiction,
          "missing_receipts": missing_receipts_check, "tax_pot": tax_pot,
          "deposit_protection": deposit_protection, "cis_verification": cis_verification,
          "bank_change": bank_change}
DATED = {"deposit_protection"}  # checks given `as_of` = the run's `today` unless the manifest sets it


def load_manifest(client_dir) -> dict:
    p = Path(client_dir) / "client.json"
    m = json.loads(p.read_text(encoding="utf-8"))
    if m.get("schemaVersion") != SCHEMA_VERSION:
        raise ValueError(f"{p}: schemaVersion {m.get('schemaVersion')!r}, expected {SCHEMA_VERSION}")
    return m


def parser_version(ev: dict, path) -> str:
    """put_file's parser_version for a manifest import: the parser, its options and, for bank_csv_any, the saved
    mapping (#348). A lasting store keeps rows of unchanged bytes, so a corrected option or mapping must re-parse."""
    v = [ev["parser"], ev.get("options", {}), profile_version(path) if ev["parser"] == "bank_csv_any" else None]
    return hashlib.sha256(json.dumps(v, sort_keys=True).encode()).hexdigest()[:16]


def evidence_store(store_dir=None) -> EvidenceStore:
    """The one place a run's evidence store is built: `store_dir` (--store) is a file store there; otherwise
    $COUNTERSIGN_DB picks SQLite, originals under $COUNTERSIGN_FILES or <db>.files/ (#339); otherwise a temp file store."""
    if store_dir:
        return FileEvidenceStore(store_dir)
    if db := os.environ.get("COUNTERSIGN_DB"):
        return SqliteEvidenceStore(db, os.environ.get("COUNTERSIGN_FILES") or None)
    return FileEvidenceStore(tempfile.mkdtemp(prefix="evidence-"))


def xero_store(store_dir=None) -> EvidenceStore | None:
    """Where `xero sync` keeps Xero rows, apart from the manifest's evidence (like evidence_store): <store>/.xero for a
    --store, else <COUNTERSIGN_DB>.xero, a SQLite file beside the DB (#429, #444); None when neither is given."""
    if store_dir:
        return FileEvidenceStore(Path(store_dir) / XERO_ROOT)
    if db := os.environ.get("COUNTERSIGN_DB"):
        return SqliteEvidenceStore(db + XERO_ROOT)
    return None


def xero_rows(store_dir, m: dict) -> list[Row]:
    """A `source: xero` client's rows from `python -m engine xero sync` (xero_store), shaped for the checks (#405)."""
    if not (store := xero_store(store_dir)):
        raise ValueError(f"{m['id']} has source xero: pass the --store the Xero sync wrote to, or set COUNTERSIGN_DB")
    synced = store.rows(m["firmId"], m["id"])
    if not synced:  # an empty store must not read as a client with nothing to catch (the nightly watch's temp store)
        raise ValueError(f"{m['id']} has source xero but {store_dir or 'COUNTERSIGN_DB'} holds no synced rows: "
                         "run python -m engine xero sync")
    return for_checks(synced, (m.get("xero") or {}).get("openingBalancePence"))


def load_evidence(m: dict, firm: Path, store: EvidenceStore, root=None) -> tuple[list[Row], dict]:
    """Put a manifest's evidence in `store`; its rows in manifest order (a revised file's rows keep their place in the
    series) and {file_id: manifest path}, so a caller can cite a row by its file. Paths are relative to `root` or `firm`."""
    ids = []
    with store.lock(m["firmId"], m["id"]):  # one manifest at a time: an overlapping run cannot revive a retired path
        store.retire(m["firmId"], m["id"], [ev["path"] for ev in m.get("evidence", [])])  # first, so a failed import is recorded (#358)
        for ev in m.get("evidence", []):
            parse, opts = PARSERS[ev["parser"]], ev.get("options", {})
            path = Path(root) / ev["path"] if root else evidence_path(firm, ev["path"])
            version = parser_version(ev, path)
            ids.append(store.put_file(m["firmId"], m["id"], path, ev["kind"], lambda p: parse(p, **opts),
                                      logical_path=ev["path"], parser_version=version))
    rows = sorted(store.rows(m["firmId"], m["id"]), key=lambda r: ids.index(r.file_id) if r.file_id in ids else len(ids))
    return rows, {i: ev["path"] for i, ev in zip(ids, m.get("evidence", []))}


def run(client_dir, out=None, store_dir=None, root=None, today=None) -> dict:
    """Load evidence into the store, run every check, write <out>/<client>/<check>.json when `out` is given,
    and <out>/<client>/catches.json: every check's catches in rank() order for `today` (default date.today()).
    The store comes from evidence_store(store_dir). Evidence paths are relative to `root` when given; otherwise to
    the firm folder (<firm>/clients/<id>), with `pack/...` read from $COUNTERSIGN_PACK when it is set."""
    m = load_manifest(client_dir)
    firm = Path(client_dir).resolve().parents[1]
    rows, paths = load_evidence(m, firm, evidence_store(store_dir), root)
    rows += xero_rows(store_dir, m) if m.get("source") == "xero" else []
    pack = Path(root) / "pack" if root else pack_root() if os.environ.get("COUNTERSIGN_PACK") else firm / "pack"
    results, synced = {}, _synced(rows)
    for c in m["checks"]:
        params = c.get("params", {})
        if c["check"] in DATED:  # judged on the run's day, so the nightly watch sees a deadline pass
            params = {"as_of": (today or date.today()).isoformat(), **params}
        if c["check"] == "bank_change":  # a hold stays until a reviewer's decision releases it (#479)
            params = {"released": [d for d in releases(firm) if d.get("client_id") == m["id"]],
                      "own_accounts": m.get("accounts", []), **params}
        result = tag_sources(xero_links({"client": m["id"], "check": c["check"], **CHECKS[c["check"]](rows, params)},
                                        synced), pack)
        results[c["check"]] = result
        if out:
            d = Path(out) / m["id"]
            d.mkdir(parents=True, exist_ok=True)
            (d / f"{c['check']}.json").write_text(json.dumps(result, indent=1), "utf-8")
    if out:
        ranked = rank([x for r in results.values() for x in r.get("catches", [])], today or date.today())
        (Path(out) / m["id"] / "catches.json").write_text(json.dumps(ranked, indent=1), "utf-8")
        if "missing_receipts" in results:  # the Receipts tab's chase for this client (#385)
            doc = receipts_chase(m, results["missing_receipts"]["missing"], paths, today or date.today(), synced)
            write_chase(Path(out), m, tag_sources(doc, pack))
    return results


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(prog="python -m engine")
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run", help="run a client's checks from its client.json")
    r.add_argument("--client", required=True)
    r.add_argument("--out", default="out")
    r.add_argument("--store")
    r.add_argument("--today", type=date.fromisoformat, help="YYYY-MM-DD for ranking catches (default today)")
    w = sub.add_parser("watch", help="run every client manifest and list catches not seen in the last run")
    w.add_argument("--clients", required=True)
    w.add_argument("--state", required=True)
    w.add_argument("--out", default="out")
    w.add_argument("--store", help="evidence store folder, e.g. the one `xero sync` wrote to (default: $COUNTERSIGN_DB, "
                                   "else a temp store per client)")
    w.add_argument("--today", type=date.fromisoformat, help="YYYY-MM-DD (default today)")
    k = sub.add_parser("watch-ack", help="mark a watch batch's catches delivered (n8n posts this after Telegram sends)")
    k.add_argument("--state", required=True)
    k.add_argument("--batch")
    k.add_argument("--ids", nargs="*", default=[])
    k.add_argument("--ack", help='ack JSON file {"batch": ..., "ids": [...]} instead of --batch/--ids')
    k.add_argument("--today", type=date.fromisoformat, help="YYYY-MM-DD (default today)")
    a = ap.parse_args(argv)
    if a.cmd == "watch-ack":
        from engine.watch import watch_ack
        ack = json.loads(Path(a.ack).read_text("utf-8")) if a.ack else {"batch": a.batch, "ids": a.ids}
        print(f"{len(watch_ack(a.state, ack['batch'], ack['ids'], a.today))} delivered in batch {ack['batch']}")
        return
    if a.cmd == "watch":
        from engine.watch import watch
        print(f"{len(watch(a.clients, a.state, a.out, a.today, store=a.store))} new: {Path(a.out) / 'new_catches.json'}")
        return
    for name, res in run(a.client, a.out, a.store, today=a.today).items():
        print(f"{res['client']}/{name}: {Path(a.out) / res['client'] / (name + '.json')}")

"""Payment-run check (#341): every line of a payment file against the payee's history before money leaves.

Status: `hold` when the account differs from those on the payee's bills, or a bank_change catch names the payee
or invoice; `check` for a first-time payee, no details on file, over 3x the median past payment, or a repeat (same
payee, amount and reference) in the run or in the last 30 days; `pass` otherwise. Every reason carries sources.

Input: CSV (payee, sort_code, account, iban, amount in pounds, reference, invoice) or a synthetic BACS Standard
18-style file, subset: 100-char detail records, 1-6 sort code, 7-14 account, 16-17 transaction code (17 contra:
skipped), 36-46 amount in pence, 65-82 reference, 83-100 payee name; VOL1/HDR/UHL/EOF/UTL labels skipped."""
import argparse
import csv
import io
import json
import re
from datetime import date, timedelta
from pathlib import Path
from statistics import median

from engine.bank import pence as csv_pence, read_bank
from engine.catches.bank_change import same_account

INVOICE = re.compile(r"\b[A-Z]{2,4}(?:-[A-Z0-9]+)+\b")
LABELS = ("VOL1", "HDR", "UHL", "EOF", "UTL")


def payee_key(name: str) -> str:
    """First word of the name, letters and digits only: 'BLUEBELL COFFEE IMPORT' and 'bluebell_coffee' -> 'bluebell'."""
    return re.sub(r"[^a-z0-9]", "", (name.replace("_", " ").split() or [""])[0].casefold())


def _words(name: str) -> tuple[str, ...]:
    return tuple(re.findall(r"[a-z0-9]+", name.replace("_", " ").casefold()))


def payee_keys(names):
    """Name -> payee key: the first word, or, when two of `names` share a first word, the full name of the one whose
    words start the name ('OAK FURNITURE LTD' -> 'oak_furniture'); a name matching neither gets its own key, so it
    never takes another supplier's history or hold (#513). `names` = suppliers, or a payee history's keys."""
    firsts = {}
    for n in names:
        firsts.setdefault(payee_key(n), set()).add(_words(n))
    def key(name: str) -> str:
        w, first = _words(name), payee_key(name)
        shared = firsts.get(first, set())
        if len(shared) <= 1:
            return first
        full = next((s for s in sorted(shared, key=len, reverse=True) if len(s) > 1 and w[:len(s)] == s), None)
        return "_".join(full or w)
    return key


def account(sort_code: str, number: str, iban: str = "") -> str:
    if iban.strip():
        return re.sub(r"\s", "", iban).upper()
    s, n = re.sub(r"\D", "", sort_code), re.sub(r"\D", "", number)
    return f"{s[:2]}-{s[2:4]}-{s[4:]} {n}"


def _line(payee, acct, pence, reference, invoice, source) -> dict:
    inv = invoice or (INVOICE.search(reference) or [""])[0]
    return {"payee": payee, "key": payee_key(payee), "account": acct, "pence": pence, "reference": reference,
            "invoice": inv or None, "source": source}


def read_csv(path, rel: str) -> list[dict]:
    with open(path, encoding="utf-8-sig", newline="") as fh:  # a quoted field may hold a newline (#381)
        raw = fh.read()
    text = re.split(r"\r\n|\r|\n", raw)  # lines as StringIO(newline="") yields them: LF, CRLF or CR-only files
    out, rows = [], csv.DictReader(io.StringIO(raw, newline=""))
    if not {"payee", "amount"} <= {re.sub(r"\W+", "_", k.strip().lower()) for k in rows.fieldnames or []}:
        raise ValueError(f"{rel}: line 1 is not a header naming payee and amount (has the file no header row?)")
    end = rows.line_num
    for r in rows:
        n = end + 1  # the record's first line in the file, after any blank lines DictReader skipped
        while n < rows.line_num and not text[n - 1].strip():
            n += 1
        end = rows.line_num
        if None in r:  # DictReader keeps the extra fields under None
            raise ValueError(f"{rel}: row {n} has more fields than the header")
        # a cell's line breaks are spaces, so the held CSV never splits a payment across records
        r = {re.sub(r"\W+", "_", k.strip().lower()): re.sub(r"[\r\n]+", " ", v or "").strip() for k, v in r.items()}
        if not re.fullmatch(r"[+-]?\d[\d,]*(\.\d{1,2})?", r.get("amount", "")):
            raise ValueError(f"{rel}: row {n} has no amount in pounds ({r.get('amount')!r})")
        out.append(_line(r["payee"], account(r.get("sort_code", ""), r.get("account", ""), r.get("iban", "")),
                         csv_pence(r["amount"]), r.get("reference", ""), r.get("invoice", ""),
                         {"file": rel, "row": n, "excerpt": "\n".join(text[n - 1:end])}))
    return out


def read_bacs(path, rel: str) -> list[dict]:
    out = []
    for n, rec in enumerate(Path(path).read_text("ascii").splitlines(), start=1):
        if not rec.strip() or rec.startswith(LABELS) or rec[15:17] == "17":
            continue
        rec = rec.ljust(100)  # trailing spaces of the payee name may have been trimmed
        if len(rec) > 106 or not (rec[:14] + rec[35:46]).isdigit():
            raise ValueError(f"{rel}: line {n} is not a Standard 18 detail record")
        out.append(_line(rec[82:100].strip(), account(rec[0:6], rec[6:14]), int(rec[35:46]), rec[64:82].strip(), "",
                         {"file": rel, "line": n, "excerpt": rec.rstrip()}))
    return out


def read_run(path, rel: str | None = None) -> list[dict]:
    rel = rel or Path(path).name
    return read_csv(path, rel) if str(path).lower().endswith(".csv") else read_bacs(path, rel)


def _cite(path: str, loc, excerpt: str) -> dict:
    """A source in a manifest file: `pack/...` relative to the pack, anything else in the firm folder. The locator is
    a PDF's page, an email's Message-ID, or a row."""
    where = {"file": path.removeprefix("pack/")} if path.startswith("pack/") else {"file": path, "root": "firm"}
    at = {".pdf": "page", ".eml": "message_id"}.get(Path(path).suffix.lower(), "row")
    return {**where, at: loc, "excerpt": excerpt}


def manifest_inputs(client_dir, store_dir=None, synced=()) -> tuple[list[dict], list[dict]]:
    """The bills and bank_change catches in a client's manifest evidence (#396), loaded through the run's evidence
    store (engine.run.evidence_store) and judged by engine.run's bank_change check with `synced` (a Xero client's rows,
    so an email can name a synced bill, #488); sources cite the manifest files or the synced Xero records."""
    from engine.run import bank_change, evidence_store, load_evidence, load_manifest
    m = load_manifest(client_dir)
    rows, paths = load_evidence(m, Path(client_dir).resolve().parents[1], evidence_store(store_dir))
    rows = [r for r in rows if r.file_id in paths]  # manifest files only (not intake rows), so every source has a file
    bills = [{**r.fields, "sources": [_cite(paths[r.file_id], r.locator, r.excerpt)]} for r in rows
             if r.kind == "document" and "payable_pence" in r.fields]
    xero = {(r.file_id, r.locator): r.fields["source"] for r in synced if "source" in r.fields}  # one record per row
    cite = lambda s: (_cite(paths[s["file_id"]], s["row"], s["excerpt"]) if s["file_id"] in paths  # noqa: E731
                      else {**xero[(s["file_id"], s["row"])], "row": s["row"], "excerpt": s["excerpt"]})
    catches = bank_change(rows + [r for r in synced if "source" in r.fields], {})["catches"]
    return bills, [{**c, "sources": [cite(s) for s in c["sources"]]} for c in catches]


def pack_inputs(bank_files: list[str], bills=(), paid=(), catches=()) -> tuple[dict, list[dict]]:
    """Payee history {key: {"accounts": {account: [sources]}, "paid": [bank lines out]}} from `bills` (shaped as
    engine/suppliers.py reads them, with `sources`: a manifest's, or a Xero client's synced bills, #405) and the bank
    CSVs given; `catches` (bank_change's, invoice or not) pass through. `paid`: more bank lines out, {date, pence
    (negative), payee, source}, e.g. from a manifest's evidence."""
    hist, key = {}, payee_keys([b["supplier"] for b in bills])
    for b in bills:
        k = hist.setdefault(key(b["supplier"]), {"name": key(b["supplier"]), "domains": [], "accounts": {},
                                                       "phone": b.get("phone"), "invoices": {}, "paid": []})
        k["domains"] += [b["domain"]] if b.get("domain") else []
        if acct := account(b["sort_code"], b["account"]) if b.get("account") else b.get("iban"):  # a Xero IBAN (#429)
            k["accounts"].setdefault(acct, b["sources"][:1])
        k["invoices"][b["id"]] = {"pence": b["payable_pence"], "due": b["due"], "sources": b["sources"]}
    for r in (r for f in bank_files for r in read_bank(f) if r["out"]):
        hist.setdefault(key(r["description"]), {"accounts": {}, "paid": []})["paid"].append(
            {"date": r["date"], "pence": -r["out"], "payee": r["description"], "source": {**r["source"], "excerpt": r["description"]}})
    for x in paid:
        hist.setdefault(key(x["payee"]), {"accounts": {}, "paid": []})["paid"].append(x)
    return hist, list(catches)


def _gbp(p: int) -> str: return f"£{p / 100:,.2f}"  # noqa: E704


def check_run(lines: list[dict], hist: dict, catches: list[dict], today: date) -> list[dict]:
    out, seen, since = [], set(), (today - timedelta(days=30)).isoformat()
    key = payee_keys(hist)  # the history's own keys tell which first words two suppliers share (#513)
    for ln in lines:
        k = key(ln["payee"])
        p, who = hist.get(k, {"accounts": {}, "paid": []}), ln["payee"]
        p = {**p, "paid": [x for x in p["paid"] if x["date"] <= today.isoformat()]}  # posted by the run date
        on_file, hold, check = [s for v in p["accounts"].values() for s in v], [], []
        if p["accounts"] and not same_account(ln["account"], p["accounts"]):  # a GB IBAN by its sort code and account
            hold.append({"code": "bank_details_differ", "sources": [ln["source"]] + on_file,
                         "text": f"Pays {ln['account']}; the bills on file for {who} name {', '.join(p['accounts'])}."})
        for c in catches:  # a catch names its payee by supplier or a phish.<payee> id; bank_change.<sender> names none
            named = c.get("supplier") or (c["id"].removeprefix("phish.") if c["id"].startswith("phish.") else None)
            if (named and k == key(named)) or (ln["invoice"] and c.get("invoice") == ln["invoice"]):
                hold.append({"code": "bank_change_request", "sources": c["sources"],
                             "text": f"{c['title']}. {c.get('action', 'Phone the payee on a number already on file')} before paying."})
        paid = [-x["pence"] for x in p["paid"]]
        if ln["pence"] <= 0:
            check.append({"code": "amount_not_positive", "sources": [ln["source"]], "text": "The amount is not above £0."})
        if not paid:
            check.append({"code": "first_time_payee", "sources": [ln["source"]], "text": f"No earlier payment to {who}."})
        elif ln["pence"] > 3 * median(paid):
            check.append({"code": "amount_unusual", "sources": [ln["source"]] + [x["source"] for x in p["paid"]],
                          "text": f"{_gbp(ln['pence'])} is over 3x the median {_gbp(int(median(paid)))} paid to {who}."})
        if not p["accounts"]:
            check.append({"code": "no_details_on_file", "sources": [ln["source"]],
                          "text": f"No bank details for {who} on file to compare."})
        dup = (k, ln["pence"], ln["reference"])
        recent = [x for x in p["paid"] if since <= x["date"] and -x["pence"] == ln["pence"]
                  and ln["reference"] and (ln["reference"] in x["payee"].split()  # or its own field (#381)
                                           or ln["reference"].casefold() == (x.get("reference") or "").casefold())]
        if dup in seen or recent:
            check.append({"code": "duplicate", "sources": [ln["source"]] + [x["source"] for x in recent],
                          "text": f"Same payee, amount and reference {'already paid on ' + recent[0]['date'] if recent else 'earlier in this run'}."})
        seen.add(dup)
        reasons = hold + check or [{"code": "matches_history", "sources": on_file[:1] + [p["paid"][-1]["source"]],
                                    "text": f"Details match {who}'s bills; {len(paid)} earlier payments, median {_gbp(int(median(paid)))}."}]
        out.append({**{k: v for k, v in ln.items() if k != "key"},
                    "status": "hold" if hold else "check" if check else "pass", "reasons": reasons})
    return out


def report(client_dir, run_file, today: date, store_dir=None) -> dict:
    """payment_run.json (engine/CONTRACT.md) for one run file against a client manifest's evidence: its bank lines,
    and its bills and bank_change catches (manifest_inputs, any client, #396). A `source: xero` client also gets its
    synced bank lines and bills (payee bank details) from `store_dir` (#405)."""
    import hashlib
    from engine.paths import evidence_path
    from engine.run import PARSERS, load_manifest, xero_rows
    m, firm, path = load_manifest(client_dir), Path(client_dir).resolve().parents[1], Path(run_file).resolve()
    paid, seen = [], set()  # money out on every transaction file in the manifest, read from this firm's folder
    for ev in (e for e in m.get("evidence", []) if e["kind"] == "transaction"):
        if (h := hashlib.sha256(evidence_path(firm, ev["path"]).read_bytes()).digest()) in seen:
            continue  # the same statement listed twice counts once, as in the evidence store
        seen.add(h)
        for f, loc, excerpt in PARSERS[ev["parser"]](evidence_path(firm, ev["path"]), **ev.get("options", {})):
            if (pence := f.get("pence", f.get("in", 0) - f.get("out", 0))) < 0:
                paid.append({"date": f["date"], "pence": pence, "payee": re.sub(r"^(CARD \d+|DD|SO|FPO|BP|BGC)\s+", "", f.get("payee") or f.get("description", "")),
                             "reference": f.get("reference"), "source": _cite(ev["path"], loc, excerpt)})
    xero = xero_rows(store_dir, m) if m.get("source") == "xero" else []
    src = lambda r: {**r.fields["source"], "row": r.locator, "excerpt": r.excerpt}  # noqa: E731
    paid += [{"date": r.fields["date"], "pence": r.fields["pence"], "payee": r.fields["description"], "source": src(r)}
             for r in xero if r.kind == "transaction" and r.fields["pence"] < 0]
    bills = [{**r.fields, "sources": [src(r)]} for r in xero if r.fields.get("doc_type") == "bill"]
    rel = path.relative_to(firm).as_posix() if path.is_relative_to(firm) else path.name
    lines = read_run(path, rel)
    for ln in lines:
        ln["source"]["root"] = "firm"
    on_file, catches = manifest_inputs(client_dir, store_dir, xero)
    out = check_run(lines, *pack_inputs([], bills=on_file + bills, paid=paid, catches=catches), today)
    total, held = sum(o["pence"] for o in out), sum(o["pence"] for o in out if o["status"] == "hold")
    return {"schemaVersion": 1, "client": m["id"], "name": m["name"], "date": today.isoformat(),
            "run": {"file": rel, "format": "csv" if rel.lower().endswith(".csv") else "bacs_std18", "lines": len(out),
                    "pence": total, "display": _gbp(total)},
            "summary": {**{s: sum(o["status"] == s for o in out) for s in ("pass", "hold", "check")},
                        "held_pence": held, "held_display": _gbp(held)},
            "lines": [{"n": i, **o, "display": _gbp(o["pence"])} for i, o in enumerate(out, start=1)]}


def write(doc: dict, out_dir) -> tuple[Path, Path]:
    """<out>/<client>/payment_run.json, and payment_run_held.csv: the held lines, to take out of the bank upload
    (`line` is the row or line in the run file; text cells starting = + - @ are quoted so a spreadsheet shows them)."""
    d = Path(out_dir) / doc["client"]
    d.mkdir(parents=True, exist_ok=True)
    js, held = d / "payment_run.json", d / "payment_run_held.csv"
    js.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", "utf-8", newline="\n")
    cell = lambda v: "'" + v if isinstance(v, str) and v[:1] in ("=", "+", "-", "@", "\t", "\r") else v  # noqa: E731
    with held.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh, lineterminator="\n")
        w.writerow(["line", "payee", "account", "amount", "reference", "invoice", "reasons"])
        for o in (o for o in doc["lines"] if o["status"] == "hold"):
            w.writerow([cell(v) for v in (o["source"].get("row") or o["source"].get("line"), o["payee"], o["account"],
                        f"{o['pence'] / 100:.2f}", o["reference"], o["invoice"] or "", " | ".join(r["text"] for r in o["reasons"]))])
    return js, held


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(prog="python -m engine payments", description="check a payment run before it is sent")
    ap.add_argument("--client", required=True, help="client folder holding client.json")
    ap.add_argument("--run", required=True, help="payment run: .csv, or a BACS Standard 18-style text file")
    ap.add_argument("--out", default="out")
    ap.add_argument("--today", type=date.fromisoformat, default=date.today(), help="YYYY-MM-DD (default today)")
    ap.add_argument("--store", help="evidence store a `source: xero` client was synced into")
    a = ap.parse_args(argv)
    doc = report(a.client, a.run, a.today, a.store)
    js, held = write(doc, a.out)
    s = doc["summary"]
    print(f"{s['pass']} pass, {s['hold']} hold ({s['held_display']}), {s['check']} check: {js}; held lines: {held}")

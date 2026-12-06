"""Payment-run check (#341): every line of a payment file against the payee's history before money leaves.

Status per line: `hold` when the bank details differ from those on the payee's bills, or a bank_change catch names
the payee or the invoice; `check` when the payee was never paid before, no bank details are on file, the amount is
over 3x the median past payment, or it repeats a run line or a payment in the last 30 days (same payee, amount and
reference); `pass` otherwise. Every reason carries its sources.

Inputs: a CSV with a header row (payee, sort_code, account, iban, amount in pounds, reference, invoice), or a
synthetic BACS Standard 18-style file. Supported subset: 100-character detail records with 1-6 destination sort
code, 7-14 destination account, 15 account type, 16-17 transaction code (17 = contra, skipped), 18-35 originator
sort code, account and free field (ignored), 36-46 amount in pence, 47-64 originator name, 65-82 reference,
83-100 payee name. Label records (VOL1, HDR, UHL, EOF, UTL) and blank lines are skipped; anything else is an error."""
import csv
import re
from datetime import date, timedelta
from pathlib import Path
from statistics import median

from engine.bank import pence as csv_pence, read_bank

INVOICE = re.compile(r"\b[A-Z]{2,4}(?:-[A-Z0-9]+)+\b")
LABELS = ("VOL1", "HDR", "UHL", "EOF", "UTL")


def payee_key(name: str) -> str:
    """First word of the name, letters and digits only: 'BLUEBELL COFFEE IMPORT' and 'bluebell_coffee' -> 'bluebell'."""
    return re.sub(r"[^a-z0-9]", "", (name.replace("_", " ").split() or [""])[0].casefold())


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
    text = Path(path).read_text("utf-8-sig").splitlines()
    out = []
    for n, r in enumerate(csv.DictReader(text), start=2):
        r = {re.sub(r"\W+", "_", k.strip().lower()): (v or "").strip() for k, v in r.items()}
        out.append(_line(r["payee"], account(r.get("sort_code", ""), r.get("account", ""), r.get("iban", "")),
                         csv_pence(r["amount"]), r.get("reference", ""), r.get("invoice", ""),
                         {"file": rel, "row": n, "excerpt": text[n - 1]}))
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


def history(bills: list[dict], ledger: list[dict]) -> dict:
    """payee key -> {"accounts": {account: [sources]}, "paid": [ledger lines out]} from bills and bank lines."""
    h = {}
    for b in bills:
        p = h.setdefault(payee_key(b["supplier"]), {"accounts": {}, "paid": []})
        if b.get("account"):
            p["accounts"].setdefault(account(b["sort_code"], b["account"]), b["sources"][:1])
    for ln in ledger:
        if ln["pence"] < 0:
            h.setdefault(payee_key(ln["payee"]), {"accounts": {}, "paid": []})["paid"].append(ln)
    return h


def pack_inputs(bank_files: list[str]) -> tuple[dict, list[dict]]:
    """History and bank_change catches from the pack: bills and emails via engine/suppliers.py, bank CSVs given."""
    from engine.suppliers import payee_alerts, read_bills
    bills = read_bills()
    ledger = [{"date": r["date"], "pence": r["in"] - r["out"], "payee": r["description"],
               "source": {**r["source"], "excerpt": r["description"]}} for f in bank_files for r in read_bank(f)]
    return history(bills, ledger), payee_alerts(bills)


def _gbp(p: int) -> str:
    return f"£{p / 100:,.2f}"


def check_run(lines: list[dict], hist: dict, catches: list[dict], today: date) -> list[dict]:
    out, seen, since = [], set(), (today - timedelta(days=30)).isoformat()
    for ln in lines:
        p, who = hist.get(ln["key"], {"accounts": {}, "paid": []}), ln["payee"]
        on_file = [s for v in p["accounts"].values() for s in v]
        hold, check = [], []
        if p["accounts"] and ln["account"] not in p["accounts"]:
            hold.append({"code": "bank_details_differ", "sources": [ln["source"]] + on_file,
                         "text": f"Pays {ln['account']}; the bills on file for {who} name {', '.join(p['accounts'])}."})
        for c in catches:
            if ln["key"] == (c.get("supplier") or c["id"].removeprefix("phish.")) or (ln["invoice"] and c.get("invoice") == ln["invoice"]):
                hold.append({"code": "bank_change_request", "sources": c["sources"],
                             "text": f"{c['title']}. {c.get('action', 'Phone the payee on a number already on file')} before paying."})
        paid = [-x["pence"] for x in p["paid"]]
        if not paid:
            check.append({"code": "first_time_payee", "sources": [ln["source"]], "text": f"No earlier payment to {who}."})
        elif ln["pence"] > 3 * median(paid):
            check.append({"code": "amount_unusual", "sources": [ln["source"]] + [x["source"] for x in p["paid"]],
                          "text": f"{_gbp(ln['pence'])} is over 3x the median {_gbp(int(median(paid)))} paid to {who}."})
        if not p["accounts"]:
            check.append({"code": "no_details_on_file", "sources": [ln["source"]],
                          "text": f"No bank details for {who} on file to compare."})
        dup = (ln["key"], ln["pence"], ln["reference"])
        recent = [x for x in p["paid"] if since <= x["date"] <= today.isoformat() and -x["pence"] == ln["pence"]
                  and ln["reference"] and ln["reference"] in x["payee"].split()]
        if dup in seen or recent:
            check.append({"code": "duplicate", "sources": [ln["source"]] + [x["source"] for x in recent],
                          "text": f"Same payee, amount and reference {'already paid on ' + recent[0]['date'] if recent else 'earlier in this run'}."})
        seen.add(dup)
        reasons = hold + check or [{"code": "matches_history", "sources": on_file[:1] + [p["paid"][-1]["source"]],
                                    "text": f"Details match {who}'s bills; {len(paid)} earlier payments, median {_gbp(int(median(paid)))}."}]
        out.append({**{k: v for k, v in ln.items() if k != "key"},
                    "status": "hold" if hold else "check" if check else "pass", "reasons": reasons})
    return out

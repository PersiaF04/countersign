"""Second client, same engine: Sam Hughes (Hughes Build & Renovate), a CIS subcontractor.

Writes web/public/data/hughes.json. Run: python -m engine.clients.hughes
Invoice and statement amounts are transcribed from the PDFs and the photo (standard library
only, no PDF parser); the bank side is read from the files and checked against them.
"""
import json
from pathlib import Path

from engine.bank import read_bank
from engine.paths import PACK, tag_sources
from engine.build import fig, gbp

OUT = Path(__file__).resolve().parents[2] / "web" / "public" / "data" / "hughes.json"
THAMESIDE = "this-week/hughes/bank/Statement_2026-09-01_2026-11-30.csv"
FOUNDRY = [f"clients/hughes/bank/transactions-2026-{m}.json" for m in ("09", "10", "11")]
CHAT = "this-week/hughes/whatsapp/WhatsApp Chat - Sam Hughes/_chat.txt"
PHOTO = "this-week/hughes/whatsapp/WhatsApp Chat - Sam Hughes/00000025-PHOTO-2026-11-14-20-18-33.jpg"
CONTRACT = "clients/hughes/contracts/Brixmoor_Subcontract_Agreement_2024.pdf"
CIS_OCT = "clients/hughes/cis/Brixmoor_CIS_2026-10-05.pdf"
HMRC = "clients/hughes/hmrc/HMRC_CIS_Registration_2022-03-14.pdf"
STANDARD_RATE = 0.20
REAL_VERIFICATION = "V9012345001"
PAPER = {"verification": "V9012345099", "rate": "30%", "deducted": {"HB-0425": 45000, "HB-0430": 42600}, "total": 87600,
         "source": {"file": PHOTO, "page": 1, "excerpt": "Verification Number: V9012345099 (Higher Rate 30%) · Total CIS Tax Deducted (30%): £876.00"}}
# (invoice, gross pence, labour pence) from each Brixmoor invoice PDF, page 1.
INVOICES = [("HB-0425", 160000, 150000), ("HB-0430", 142000, 142000), ("HB-0435", 156000, 148000), ("HB-0440", 138000, 138000)]


def inv_src(ref, gross, labour):
    return {"file": f"clients/hughes/sales-invoices/{ref}.pdf", "page": 1,
            "excerpt": f"{ref}: total {gbp(gross)}, CIS applies to labour {gbp(labour)} only"}


def brixmoor_credits():
    """Brixmoor credits by invoice ref in the Thameside CSV (this week) and the Foundry feed (Sep-Nov)."""
    thameside = {r["description"].split()[-1]: r for r in read_bank(THAMESIDE) if "BRIXMOOR" in r["description"]}
    foundry = set()
    for rel in FOUNDRY:
        for t in json.loads((PACK / rel).read_text(encoding="utf-8"))["Data"]["Transaction"]:
            if "BRIXMOOR" in t["TransactionInformation"] and t["CreditDebitIndicator"] == "Credit":
                foundry.add(t["TransactionInformation"].split()[-1])
    return thameside, foundry


def chat_line(text):
    lines = (PACK / CHAT).read_text(encoding="utf-8").splitlines()
    n = next(i for i, l in enumerate(lines, 1) if text in l)
    return {"file": CHAT, "line": n, "excerpt": lines[n - 1].strip()}


def cis_check(thameside):
    """For each invoice: CIS taken = gross - net paid; over = taken - 20% of labour."""
    rows = []
    for ref, gross, labour in INVOICES:
        bank = thameside[ref]
        taken = gross - bank["in"]
        rows.append({"invoice": ref, "gross": gross, "labour": labour, "net_paid": bank["in"], "cis_taken": taken,
                     "rate": round(taken / labour, 4), "over": taken - round(labour * STANDARD_RATE),
                     "sources": [inv_src(ref, gross, labour),
                                 {**bank["source"], "excerpt": f"{bank['date']} {bank['description']} {gbp(bank['in'])}"}]})
    return rows


def build() -> dict:
    thameside, foundry = brixmoor_credits()
    rows = cis_check(thameside)
    for r in rows:
        if r["invoice"] in PAPER["deducted"]:
            assert r["cis_taken"] == PAPER["deducted"][r["invoice"]], r  # photo agrees with the bank
    over = sum(r["over"] for r in rows)
    over_src = [s for r in rows for s in r["sources"]] + [PAPER["source"]]
    real_src = [{"file": CONTRACT, "page": 1, "excerpt": "verified with HMRC under standard 20% CIS status (Verification Ref: V9012345001)"},
                {"file": CIS_OCT, "page": 1, "excerpt": "Verification Number V9012345001, HB-0420 at 20%"},
                {"file": HMRC, "page": 1, "excerpt": "registered as a subcontractor ... at the standard rate of 20%"}]
    only = [thameside[k] for k in sorted(thameside) if k not in foundry]
    only_src = [{**r["source"], "excerpt": f"{r['date']} {r['description']} {gbp(r['in'])}"} for r in only]
    unexplained = sum(r["in"] for r in only)
    figures = [
        fig("cis.over_deducted", "CIS taken above the 20% Sam is registered for", over, over_src,
            "For HB-0425, 0430, 0435, 0440: (invoice total − Thameside credit) − 20% of labour; each works out at 30%, so 10% of "
            + " + ".join(gbp(r["labour"]) for r in rows)),
        fig("cis.taken_30", "CIS Brixmoor took on those four invoices", sum(r["cis_taken"] for r in rows), over_src,
            "Invoice total minus the amount paid into Thameside"),
        fig("cis.due_20", "CIS Brixmoor should have taken (20% of labour)", round(sum(r["labour"] for r in rows) * STANDARD_RATE),
            [r["sources"][0] for r in rows] + real_src[2:], "20% of the labour lines; materials are not liable"),
        fig("income.thameside_only", "Brixmoor money only in the Thameside file", unexplained, only_src,
            f"Brixmoor credits {', '.join(r['description'].split()[-1] for r in only)} are in the Thameside CSV Sam sent on 2 Dec, "
            "not in the Foundry bank feed the books use"),
    ]
    return {
        "client": "hughes", "name": "Hughes Build & Renovate", "contact": "Sam Hughes", "fixture": False,
        "trigger": {"chat_line": "Why did one contractor pay me less in October?",
                    "source": chat_line("pay me less in October")},
        "alerts": [{"id": "cis.wrong_verification", "severity": "red",
                    "title": "Brixmoor is deducting CIS at 30% under the wrong verification number",
                    "detail": f"Brixmoor's paper statement uses {PAPER['verification']} (higher rate 30%). Sam's number is "
                              f"{REAL_VERIFICATION} at the standard 20%, on Brixmoor's own contract and its October statement.",
                    "amount": figures[0],
                    "action": f"Ask Brixmoor to refund {gbp(over)} and re-verify Sam as {REAL_VERIFICATION}",
                    "rule": {"name": "GOV.UK: CIS deductions and paying subcontractors",
                             "url": "https://www.gov.uk/what-you-must-do-as-a-cis-contractor/make-deductions-and-pay-subcontractors"},
                    "sources": [PAPER["source"]] + real_src}],
        "verdict": {"answer": "act", "headline": f"Ask Brixmoor to refund {gbp(over).replace('.00', '')} and fix the verification number",
                    "conditions": [f"Since HB-0425 Brixmoor has taken 30% of labour instead of 20%: {gbp(over)} too much over four invoices.",
                                   f"Every payment from 2 Oct ({gbp(unexplained)}) went to a Thameside account, not Foundry, so it is missing from the books."],
                    "figures": [f["id"] for f in figures]},
        "cis": rows,
        "figures": figures,
        "cant_tell": ["Whether Brixmoor has reported the 30% deductions to HMRC under Sam's UTR, so they count towards his tax bill",
                      "Whose name the Thameside account (12-34-59 45678123) is in and why Brixmoor pays there when the invoices say Foundry",
                      "Whether the MTD update to 5 Oct missed the HB-0420 payment of 2 Oct, which only shows in the Thameside file",
                      "Brixmoor's statement for the month to 5 Dec (HB-0435 and HB-0440 are worked out from the invoices and the bank)"],
        "question_for_sam": {"text": "Did Brixmoor ask you for new bank or CIS details in October, and is the Thameside account a business account in your name?",
                             "why": "Sam's own number V9012345001 gets Brixmoor back to 20%, and money paid into Thameside has to go in his books.",
                             "source": {"file": "this-week/hughes/transcripts/00000026-AUDIO-2026-12-02-21-47-10.txt", "line": 1,
                                        "excerpt": "they pay into my other account now, since October I think. Their office changed something."}},
    }


def main():
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(tag_sources(build()), indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()

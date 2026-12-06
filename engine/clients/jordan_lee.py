"""Jordan Lee, freelance motion designer: "How much do I need for 31 January?"

Writes web/public/data/jordan-lee.json. Run: python -m engine.clients.jordan_lee
The preparer's 2025-26 draft return is not in the pack, so no tax is computed: only what the records show.
"""
import csv
import json
from pathlib import Path

from engine.paths import PACK, tag_sources
from engine.build import fig, gbp
from engine.firm import load_firm
from engine.vat import read_xlsx

FIRM = load_firm()
REVIEWER, PREPARER = (next((p.name.split()[0] for p in FIRM.reviewers if p.role == r), f"the {r}")
                      for r in ("reviewer", "preparer"))
OUT = Path(__file__).resolve().parents[2] / "web" / "public" / "data" / "jordan-lee.json"
SHEET = "clients/jordan-lee/invoices/Invoices 2025-26.xlsx"
PROFILE = "clients/jordan-lee/PROFILE.md"
CHAT = "this-week/jordan-lee/whatsapp/WhatsApp Chat - Jordan Lee/_chat.txt"
VOICE = "this-week/jordan-lee/transcripts/00000004-AUDIO-2026-12-03-22-14-00.txt"
ASSISTANT = "this-week/jordan-lee/email/01_2026-12-01_0914_assistant_reply.eml"
BANK_NOV = "clients/jordan-lee/bank/transactions-2026-11.json"
TAX_YEAR = ("2025-04-06", "2026-04-05")
VAT_THRESHOLD = 9_000_000
POA = 335_790  # each 2025-26 payment on account, chat line 3


def line_of(rel, text):
    lines = (PACK / rel).read_text(encoding="utf-8").splitlines()
    n = next(i for i, l in enumerate(lines, 1) if text in l)
    return {"file": rel, "line": n, "excerpt": lines[n - 1].strip()[:200]}


def invoices():
    cells, rows = read_xlsx(SHEET)["Invoices"], []
    iso = lambda d: d if "-" in d else "-".join(reversed(d.split("/")))  # the sheet mixes 2026-10-01 and 01/10/2026
    for r in range(2, 1000):
        if not cells.get(f"A{r}", "").startswith("JL-"):
            break
        rows.append({"ref": cells[f"A{r}"], "date": iso(cells[f"B{r}"]), "cur": cells[f"E{r}"], "row": r,
                     "pence": round(float(cells[f"F{r}"]) * 100), "paid": iso(cells[f"G{r}"]) if f"G{r}" in cells else None})
    return rows


def usd_rate(day):
    rel = f"reference/exchange_rates/monthly_csv_{day[:7]}.csv"
    with (PACK / rel).open(newline="", encoding="utf-8", errors="replace") as fh:
        n, rec = next((i, r) for i, r in enumerate(csv.reader(fh), 1) if r[2] == "USD")
    return float(rec[3]), {"file": rel, "row": n, "excerpt": ",".join(rec)}


def cell(r, text):
    return {"file": SHEET, "cell": f"Invoices!F{r['row']}", "excerpt": f"{r['ref']} {text}"}


def receipts_2025_26(rows):  # cash basis; dollars at HMRC's rate for the month received
    inside = [r for r in rows if r["paid"] and TAX_YEAR[0] <= r["paid"] <= TAX_YEAR[1]]
    uk = [r for r in inside if r["cur"] == "GBP"]
    usd, usd_src = 0, []
    for r in (r for r in inside if r["cur"] == "USD"):
        rate, src = usd_rate(r["paid"])
        usd += round(r["pence"] / rate)
        usd_src += [cell(r, f"${r['pence'] // 100:,} paid {r['paid']}"), src]
    return sum(r["pence"] for r in uk), [cell(r, f"paid {r['paid']}") for r in uk], usd, usd_src


def uk_rolling(rows, end):  # UK invoices dated in the 12 months to end (YYYY-MM); US work is outside UK VAT
    y, m = int(end[:4]), int(end[5:])
    start = f"{y - 1}-{m + 1:02d}" if m < 12 else f"{y}-01"
    hit = [r for r in rows if r["cur"] == "GBP" and start <= r["date"][:7] <= end]
    return sum(r["pence"] for r in hit), [{"file": SHEET, "cell": f"Invoices!F{hit[0]['row']}:F{hit[-1]['row']}",
                                           "excerpt": f"{len(hit)} UK invoices dated {start} to {end}"}]


def bank_line(rel, info):
    return line_of(rel, f'"TransactionInformation": "{info}"')


def savings_out():
    total, src = 0, []
    for m in ("09", "10", "11"):
        rel = f"clients/jordan-lee/bank/transactions-2026-{m}.json"
        for t in json.loads((PACK / rel).read_text(encoding="utf-8"))["Data"]["Transaction"]:
            if t["TransactionInformation"] == "FPO J LEE SAVINGS POT":
                total += round(float(t["Amount"]["Amount"]) * 100)
        src.append({**bank_line(rel, "FPO J LEE SAVINGS POT"), "excerpt": f"FPO J LEE SAVINGS POT, 2026-{m}"})
    return total, src


def build() -> dict:
    rows = invoices()
    uk, uk_src, usd, usd_src = receipts_2025_26(rows)
    poa_src = [line_of(CHAT, "July payment on account"), line_of(CHAT, "same as January"), line_of(CHAT, "just paid the HMRC July")]
    sep_, _ = uk_rolling(rows, "2026-09")
    oct_, oct_src = uk_rolling(rows, "2026-10")
    saved, saved_src = savings_out()
    lee, voice, said = bank_line(BANK_NOV, "FPI J LEE"), line_of(VOICE, "own savings"), line_of(ASSISTANT, "record it as income")
    growth = round(((uk + usd) / 4_920_000 - 1) * 100)
    assert sep_ < VAT_THRESHOLD <= oct_
    figures = [
        fig("poa.paid_2025_26", "Already paid on account for 2025-26", 2 * POA, poa_src,
            "Two payments on account of £3,357.90 (January and July 2026); they come off the 2025-26 bill"),
        fig("income.2025_26", "Fees received in 2025-26 (cash basis)", uk + usd, uk_src + usd_src,
            f"UK fees paid 6 Apr 2025 to 5 Apr 2026 ({gbp(uk)}) plus Parallax dollars at HMRC's monthly rate ({gbp(usd)})"),
        fig("income.2024_25", "Turnover in 2024-25, the year the payments on account came from", 4_920_000,
            [line_of(PROFILE, "2024-25 turnover £49,200.00")], "From the client profile"),
        fig("vat.uk_12m_oct", "UK invoices in the 12 months to 31 Oct 2026", oct_, oct_src,
            f"Over the £90,000 VAT threshold for the first time; the 12 months to September were {gbp(sep_)}"),
        fig("bank.j_lee_6nov", "Money in from J LEE on 6 Nov", 300_000, [lee, voice, said],
            "Jordan's voice note says it is his own savings; his assistant says it is client income"),
        fig("bank.to_savings", "Moved out to J LEE SAVINGS POT, Sep to Nov", saved, saved_src, "Six FPO transfers"),
    ]
    return {
        "client": "jordan-lee", "name": "Jordan Lee", "contact": "Jordan Lee", "fixture": False,
        "trigger": {"chat_line": "How much do I need for 31 January?", "source": line_of(CHAT, "How much do I need for 31 January")},
        "alerts": [
            {"id": "vat.threshold", "severity": "red", "title": "Jordan's UK fees passed the £90,000 VAT threshold at the end of October",
             "detail": f"UK invoices in the 12 months to 31 Oct 2026 were {gbp(oct_)} and he is not registered. "
                       "He had to tell HMRC by 30 Nov 2026 and is liable from 1 Dec 2026. Parallax is a US business, so its fees don't count.",
             "action": f"{REVIEWER} to tell Jordan before his next invoice and register him for VAT from 1 Dec 2026",
             "rule": {"name": "GOV.UK: Register for VAT", "url": "https://www.gov.uk/register-for-vat/when-to-register"},
             "sources": oct_src + [line_of(PROFILE, "Not registered for UK VAT")]},
            {"id": "assistant.contradicts", "severity": "amber", "title": "Jordan's assistant called his own savings client income",
             "detail": f"The assistant says the £3,000.00 of 6 Nov is a rush client job. Jordan's voice note says it is his own savings, "
                       f"and {gbp(saved)} went out to his savings pot from September to November.",
             "amount": figures[4], "action": "Leave it out of income and take instructions from Jordan, not the assistant",
             "rule": {"name": "HMRC BIM31015: business receipts", "url": "https://www.gov.uk/hmrc-internal-manuals/business-income-manual/bim31015"},
             "sources": [said, voice, lee] + saved_src}],
        "verdict": {"answer": "not_yet", "headline": f"Not yet: plan for well above £3,357.90, his fees rose {growth}% in 2025-26",
                    "conditions": [
                        f"31 January = 2025-26 tax minus the {gbp(2 * POA)} paid on account, plus half of 2025-26 tax as the first 2026-27 payment on account.",
                        f"2025-26 fees were {gbp(uk + usd)} against £49,200.00 the year before, so both parts of January go up.",
                        f"September to November 2026 falls in 2026-27, so {REVIEWER} can quote January without waiting for it.",
                        "Do not count the £3,000.00 of 6 Nov, or the grocers, takeaway and gym, as business figures."],
                    "figures": [f["id"] for f in figures]},
        "figures": figures,
        "cant_tell": [f"The 2025-26 tax itself: {PREPARER}'s draft return and 2025-26 expenses are not in the files",
                      "The pounds Creekway FX actually paid for the 2025-26 dollars (estimated at HMRC's monthly rate)",
                      "Whether Parallax paid JL-2026-062 ($4,000.00, due 25 Oct): the sheet shows it unpaid, the assistant says it is in hand",
                      "Whether Jordan wants a limited company: only the assistant asked, and that is outside the engagement"],
        "question_for_jordan": {"text": "Can you confirm yourself that the £3,000 on 6 November came back from your savings, and that the grocers, takeaway and gym are personal?",
                                "why": "The assistant said the opposite, and Jordan's own word decides what goes in the return.", "source": voice},
    }


def main():
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(tag_sources(build()), indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()

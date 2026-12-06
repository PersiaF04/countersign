"""Third client: Helen Carter, landlord of 27 Coppermill Road (3 flats via Hollybush). How much to put aside for 2026-27 tax?

Writes web/public/data/carter.json. Run: python -m engine.clients.carter
Costs and April-October rent come from Helen's workbook (read cell by cell); November and the corrections are
transcribed from the Hollybush, Thornmere and Plumb Line PDFs (standard library only, no PDF parser).
"""
import json
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

from engine.bank import pence
from engine.paths import PACK, tag_sources
from engine.build import fig, gbp
from engine.vat import read_xlsx

OUT = Path(__file__).resolve().parents[2] / "web" / "public" / "data" / "carter.json"
SHEET = "clients/carter/spreadsheet/Flats 2026-27.xlsx"
CHAT = "this-week/carter/whatsapp/WhatsApp Chat - Helen Carter/_chat.txt"
VOICE = "this-week/carter/transcripts/00000001-AUDIO-2026-12-03-19-12-00.txt"
NOV = "this-week/carter/Hollybush_Statement_2026-11.pdf"
TENANCY = "clients/carter/tenancy/Flat2_Tenancy_Summary_2026-10-03.pdf"
FLAT3 = "clients/carter/mortgages/Thornmere_Printout_Sep-Nov_2026_Flat3_TM-BTL-440103.pdf"
FLAT3_2025 = "clients/carter/mortgages/Thornmere_Annual_2025_Flat3_TM-BTL-440103.pdf"
BANK = "clients/carter/bank/2026-{}.pdf"
DEPOSIT = 248077
SALARY = 3600000  # 2025-26 P60, PROFILE.md; 2026-27 salary not in the records
ALLOWANCE, BASIC_BAND = 1257000, 3770000  # 2026-27 personal allowance and basic rate band (England)
# Nov statement (this week): management fees for Flats 1-3, £36 refund of October's Flat 1 overcharge, WSE-4189.
NOV_COSTS = [(29520 + 30960 + 30240, "Management fees 12% + VAT: 295.20 + 309.60 + 302.40"),
             (-3600, "Fee adjustment credit - refund of October management fee overcharge 36.00"),
             (16800, "Contractor invoice WSE-4189 - Waltham Spark Electrical -168.00")]
# Dec-Mar, per month: agent fee 12% + VAT of £6,300 rent, insurance, accountant's fee, bank fee, Nov electricity, 4 cleans.
RUN_RATE = 90720 + 11800 + 21000 + 800 + 3860 + 4 * 2400


def src(file, excerpt, **at):
    return {"file": file, **at, "excerpt": excerpt}


def line_of(rel, text):
    lines = (PACK / rel).read_text(encoding="utf-8").splitlines()
    n = next(i for i, l in enumerate(lines, 1) if text in l)
    return src(rel, lines[n - 1].strip(), line=n)


def flat3_interest(first=5, last=16):
    """Flat 3 repayment loan, 5% fixed, £1,180 a month from £158,448.11 on 31/12/2025. Month 1 = Jan 2026.
    Interest for the DDs in the tax year: 1 May 2026 (5) to 1 Apr 2027 (16). Sep-Nov must match the printout."""
    bal, out = 15844811, {}
    for m in range(1, last + 1):
        i = int((Decimal(bal) * 5 / 1200).quantize(Decimal(1), ROUND_HALF_UP))
        bal -= 118000 - i
        out[m] = i
    assert (out[9], out[10], out[11]) == (64262, 64038, 63813), out  # printout: 642.62, 640.38, 638.13
    return sum(out[m] for m in range(first, last + 1))


def income_tax(income):
    taxable = max(0, income - ALLOWANCE)
    basic = min(taxable, BASIC_BAND)
    return (basic * 20 + (taxable - basic) * 40 + 50) // 100


def build() -> dict:
    wb = read_xlsx(SHEET)
    rent, costs = wb["Rent"], wb["Costs"]
    rent_sheet = sum(pence(rent[f"{c}{r}"]) for c in "CDE" for r in range(5, 12))
    nov_rent = 205000 + 215000 + 210000
    rent_year = rent_sheet + nov_rent + 4 * 630000
    mortgage_sheet, architect = pence(costs["G112"]), pence(costs["G96"])
    assert "PLA-2611" in costs["D96"] and pence(rent["F11"]) == DEPOSIT
    costs_to_date = pence(costs["G103"]) - mortgage_sheet - architect + sum(p for p, _ in NOV_COSTS)
    costs_year = costs_to_date + 4 * RUN_RATE
    profit = rent_year - costs_year
    finance = 12 * 65000 + 12 * 69000 + flat3_interest()
    on_property = income_tax(SALARY + profit) - income_tax(SALARY)
    credit = (min(finance, profit, SALARY + profit - ALLOWANCE) * 20 + 50) // 100
    tax = on_property - credit
    sheet_src = [src(SHEET, "Total Rent & Other Income 46,580.77 less Total Costs 35,715.50", cell="Notes!B5")]
    rent_src = [src(SHEET, "Flats 1-3, April-October 2026: 2,050 + 2,150 + 2,100 a month", cell="Rent!C5:E11"),
                src(NOV, "Rent received 01/11 2050.00, 03/11 2150.00, 01/11 2100.00", page=1)]
    cost_src = [src(SHEET, "Total Costs 35,715.50", cell="Costs!G103"),
                src(SHEET, "Mortgage 17,640 (whole Direct Debits, capital included)", cell="Costs!G112"),
                src(SHEET, "Plumb Line Architects ... loft conversion ... (PLA-2611) 1800, filed under Repairs", cell="Costs!G96")] + \
               [src(NOV, t, page=1) for _, t in NOV_COSTS]
    fin_src = [src("clients/carter/mortgages/Thornmere_Printout_Sep-Nov_2026_Flat1_TM-BTL-440101.pdf", "Interest-only, 650.00 a month, all interest", page=1),
               src("clients/carter/mortgages/Thornmere_Printout_Sep-Nov_2026_Flat2_TM-BTL-440102.pdf", "Interest-only, 690.00 a month, all interest", page=1),
               src(FLAT3_2025, "Closing balance 31/12/2025 158,448.11, 5.00% fixed repayment", page=1),
               src(FLAT3, "Interest Sep-Nov 642.62 + 640.38 + 638.13 = 1,921.13", page=1)]
    pot_src = [src(BANK.format(m), f"TFR HARTWELL SAVINGS 56781299 TAX POT 800.00 ({d})", page=1) for m, d in (("09", "28/09"), ("11", "27/11"))]
    dep_src = [src(TENANCY, "Security Deposit £2,480.77 · received by agent 01/10/2026 · Deposit Held By: Landlord", page=1),
               src("clients/carter/agent-statements/Hollybush_Statement_2026-10.pdf", "01/10/2026 Tenant funds released 2480.77", page=1),
               line_of(VOICE, "deposit"),
               src(BANK.format("10"), "28/10/2026 TFR TO HARTWELL SAVINGS 56781299 2,500.00", page=1)]
    tax_src = rent_src + cost_src + fin_src + [line_of("clients/carter/PROFILE.md", "P60 salary")]
    figures = [
        fig("tax.set_aside", "Tax to put aside for 2026-27 on the flats", tax, tax_src,
            f"Tax on salary + property profit minus tax on salary alone ({gbp(on_property)}), less 20% of mortgage interest "
            f"({gbp(credit)}). 2026-27 bands: £12,570 allowance, £37,700 at 20%, then 40%; salary assumed {gbp(SALARY)}"),
        fig("tax.per_month", "Set aside per month (tax ÷ 12)", round(tax / 12), tax_src + pot_src,
            "Her tax pot transfers are £800 (28 Sep, 27 Nov; none in October)"),
        fig("profit.year", "Property profit 2026-27 (projected)", profit, rent_src + cost_src,
            f"Rent {gbp(rent_year)} (12 months) less costs {gbp(costs_year)}: to-date costs plus Dec-Mar at {gbp(RUN_RATE)} a month, no further repairs"),
        fig("profit.to_date", "Property profit April-November 2026", rent_sheet + nov_rent - costs_to_date, rent_src + cost_src,
            "Rent less costs to date; the deposit, the architect and mortgage payments are out"),
        fig("sheet.net", "Net position on Helen's spreadsheet", pence(wb["Notes"]["B5"]), sheet_src,
            "Counts the deposit as income and deducts whole mortgage payments and the architect"),
        fig("finance.year", "Mortgage interest 2026-27 (20% tax credit, not a deduction)", finance, fin_src,
            "12 DDs May 2026-Apr 2027: 650 + 690 + Flat 3 interest on the 5% schedule, checked against the Sep-Nov printout"),
        fig("capital.architect", "Architect fees for the loft (capital, not a repair)", architect,
            [cost_src[2], src("clients/carter/repairs/PLA-2611_PlumbLineArchitects_2026-11-09.pdf",
                              "Measured survey and planning drawings for proposed new loft conversion above Flat 3, £1,800.00", page=1)],
            "Spending on a new loft is an improvement; it counts towards the property's cost when sold"),
        fig("deposit.flat2", "Flat 2 deposit counted as income", DEPOSIT, dep_src, "Tenant's money, not rent: out of income, into a scheme"),
    ]
    return {
        "client": "carter", "name": "27 Coppermill Road", "contact": "Helen Carter", "fixture": False,
        "trigger": {"chat_line": "Quick one, how much should I put aside for tax this year?", "when": "2026-12-04T08:05:00",
                    "source": line_of(CHAT, "put aside for tax")},
        "alerts": [{"id": "deposit.unprotected", "severity": "red",
                    "title": "Flat 2's £2,480.77 deposit is in Helen's savings, not a protection scheme",
                    "detail": "Hollybush released Marcus Bello's deposit to Helen on the October statement and she moved it to savings. "
                              "A landlord holding a deposit must protect it within 30 days of receiving it (by 31 Oct 2026) and give the tenant the prescribed information.",
                    "amount": figures[7], "action": "Protect the deposit in a government-backed scheme now and send Marcus the prescribed information",
                    "rule": {"name": "GOV.UK: Deposit protection schemes and landlords", "url": "https://www.gov.uk/deposit-protection-schemes-and-landlords"},
                    "sources": dep_src}],
        "verdict": {"answer": "act", "headline": f"Put aside about {gbp(round(tax, -4)).replace('.00', '')} for 2026-27, about {gbp(round(tax / 12, -2)).replace('.00', '')} a month",
                    "conditions": [f"The spreadsheet's {gbp(pence(wb['Notes']['B5']))} net is too low: profit so far is {gbp(rent_sheet + nov_rent - costs_to_date)} once the deposit, the architect and mortgage payments come out.",
                                   f"Mortgage interest ({gbp(finance)}) gives a 20% credit, not a deduction, and most of the profit is taxed at 40% on top of a {gbp(SALARY).replace('.00', '')} salary.",
                                   "The tax is due by 31 Jan 2028. If HMRC sets payments on account, half as much again for 2027-28 is due the same day."],
                    "figures": ["tax.set_aside", "tax.per_month", "profit.year"]},
        "tax": {"rent": rent_year, "costs": costs_year, "profit": profit, "finance": finance, "on_property": on_property, "credit": credit, "tax": tax},
        "figures": figures,
        "cant_tell": ["Helen's 2026-27 salary and tax code: the estimate assumes her 2025-26 P60 of £36,000, taxed in full through PAYE",
                      "Whether HMRC has set payments on account from her 2025-26 return, which would bring part of this forward to 31 Jan and 31 Jul 2027",
                      "How much is already in the Hartwell tax pot (56781299): only £800 on 28 Sep and £800 on 27 Nov are in these statements",
                      "Repairs from December to March, and interest on her savings, which is also taxable",
                      "Whether the deposit has since been registered with an insured scheme"],
        "question_for_helen": {"text": "Is your salary still about £36,000 this tax year, and has HMRC asked you for payments on account?",
                               "why": "Every extra pound of salary pushes rent profit from 20% into 40%; payments on account decide when the money is due.",
                               "source": line_of("clients/carter/PROFILE.md", "P60 salary")},
    }


def main():
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(tag_sources(build()), indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()

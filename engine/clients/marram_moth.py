"""Marram & Moth (Ellie Marsh): is Etsy worth it, or should she only sell on her own Shopify shop?

Writes web/public/data/marram-moth.json. Run: python -m engine.clients.marram_moth
Compares what each channel cost per £100 customers paid (VAT included), 1 Sep to 30 Nov 2026,
from the Etsy monthly statements and the Shopify payments export. Bill totals are transcribed
from the PDFs (standard library only) and the CSV sums are checked against them.
"""
import csv
import json
from pathlib import Path

from engine.bank import pence
from engine.paths import PACK, tag_sources
from engine.build import fig, gbp

OUT = Path(__file__).resolve().parents[2] / "web" / "public" / "data" / "marram-moth.json"
C = "clients/marram-moth/"
CHAT = "this-week/marram-moth/whatsapp/WhatsApp Chat with Ellie Marsh/WhatsApp Chat with Ellie Marsh.txt"
ETSY = {m: C + f"etsy/etsy_statement_2026_{m}.csv" for m in (9, 10, 11)}
# Total Net Seller Fees on each Etsy VAT invoice, page 1 (reverse charge, no VAT added).
ETSY_INVOICE = {9: 64570, 10: 84445, 11: 110757}
SHOPIFY_TX = C + "shopify/payment_transactions_export_1.csv"
PLAN = [(C + f"bills/Shopify_Basic_2026-{m}.pdf", 2500) for m in ("09", "10", "11")]  # £25.00, 0% RC


def rows(rel):
    with (PACK / rel).open(newline="", encoding="utf-8-sig") as fh:
        r = csv.DictReader(fh)
        for rec in r:
            yield r.line_num, rec


def money(s):
    s = s.strip()
    return 0 if s in ("", "--") else pence(s.replace("£", ""))


def etsy():
    """Sales, refunds and every fee Etsy kept, Sep-Nov. The 14 Sep £12.40 credit repays a July fee, so it is left out."""
    t = {"sales": 0, "refunds": 0, "fees": 0, "offsite": 0, "excluded": [], "sources": []}
    for m, rel in ETSY.items():
        month_fees, n = 0, 0
        for i, r in rows(rel):
            kind, fee = r["Type"], money(r["Fees & Taxes"])
            if kind == "Sale":
                t["sales"] += money(r["Amount"]); month_fees -= fee; n += 1
            elif kind == "Refund":
                t["refunds"] -= money(r["Amount"]); month_fees -= fee
            elif "duplicate transaction fee" in r["Title"]:
                t["excluded"].append({"file": rel, "row": i, "excerpt": f"{r['Date']} {r['Title']} {r['Net']}"})
            elif kind in ("Fee", "Marketing"):
                month_fees -= money(r["Net"])
                if "Offsite Ads" in r["Title"]:
                    t["offsite"] -= money(r["Net"])
        assert month_fees == ETSY_INVOICE[m], (m, month_fees)  # the CSV agrees with Etsy's VAT invoice
        t["fees"] += month_fees
        t["sources"] += [{"file": rel, "row": 2, "excerpt": f"{n} sales in 2026-{m:02d}, rows 2 to {i}"},
                         {"file": C + f"etsy/Etsy_VAT_Invoice_2026-{m:02d}.pdf", "page": 1,
                          "excerpt": f"Total Net Seller Fees {gbp(ETSY_INVOICE[m])}"}]
    return t


def shopify():
    """Card sales, refunds, chargebacks and fees dated Sep-Nov, plus three months of Shopify Basic."""
    t = {"sales": 0, "refunds": 0, "fees": sum(p for _, p in PLAN), "chargeback": [], "n": 0}
    for i, r in rows(SHOPIFY_TX):
        if not "2026-09" <= r["Transaction Date"][:7] <= "2026-11":
            continue
        amt, kind = money(r["Amount"]), r["Type"]
        if kind == "charge":
            t["sales"] += amt; t["fees"] += money(r["Fee"]); t["n"] += 1
        elif kind in ("refund", "chargeback"):
            t["refunds"] -= amt
        elif kind == "adjustment":
            t["fees"] -= amt  # the chargeback fee
        if kind in ("chargeback", "adjustment"):
            t["chargeback"].append({"file": SHOPIFY_TX, "row": i, "excerpt": f"{r['Transaction Date'][:10]} {kind} {r['Order']} {r['Amount']}"})
    t["sources"] = [{"file": SHOPIFY_TX, "row": 2, "excerpt": f"{t['n']} card sales Sep–Nov with Shopify's fee on each row"}] + \
        [{"file": f, "page": 1, "excerpt": "Shopify Basic (Monthly) £25.00, 0% reverse charge"} for f, _ in PLAN] + t["chargeback"]
    return t


def per100(fees, net):
    return round(fees * 10000 / net)


def build() -> dict:
    e, s = etsy(), shopify()
    e_net, s_net = e["sales"] - e["refunds"], s["sales"] - s["refunds"]
    e100, s100 = per100(e["fees"], e_net), per100(s["fees"], s_net)
    extra = e["fees"] - round(e_net * s["fees"] / s_net)
    lines = (PACK / CHAT).read_text(encoding="utf-8").splitlines()
    ask = next(n for n, l in enumerate(lines, 1) if "Is Etsy worth it" in l)
    figures = [
        fig("etsy.per_100", "Etsy's cut of every £100 customers paid", e100, e["sources"],
            f"Etsy fees {gbp(e['fees'])} ÷ Etsy sales after refunds {gbp(e_net)} × £100. Processing, transaction, listing, "
            "regulatory, Offsite Ads and Etsy Ads, net of refund credits; the £12.40 July fee refunded on 14 Sep is left out"),
        fig("shopify.per_100", "Shopify's cut of every £100 customers paid", s100, s["sources"],
            f"Card fees, the £10 chargeback fee and 3 × £25 Shopify Basic = {gbp(s['fees'])} ÷ Shopify sales after "
            f"refunds and the £58 chargeback {gbp(s_net)} × £100"),
        fig("etsy.sales_net", "Etsy sales Sep–Nov after refunds", e_net, e["sources"][::2], "Sale rows minus Refund rows, three statements"),
        fig("etsy.kept", "What Ellie kept from Etsy after its fees", e_net - e["fees"], e["sources"], "Etsy sales after refunds minus Etsy fees"),
        fig("etsy.extra_cost", "Etsy fees above what the same sales would cost on Shopify", extra, e["sources"] + s["sources"][:1],
            f"Etsy fees minus Etsy sales × Shopify's rate ({gbp(s100)} per £100)"),
        fig("etsy.offsite_ads", "Offsite Ads fees (12% of each sale they bring)", e["offsite"], e["sources"][1::2],
            "Offsite Ads rows on the three Etsy statements; matches the invoice lines"),
    ]
    return {
        "client": "marram-moth", "name": "Marram & Moth", "contact": "Ellie Marsh", "fixture": False,
        "trigger": {"chat_line": "Is Etsy worth it, or should I only sell on my own shop?", "when": "2026-11-12T11:04:00",
                    "source": {"file": CHAT, "line": ask, "excerpt": lines[ask - 1].strip()}},
        "alerts": [],
        "verdict": {"answer": "yes_only_if",
                    "headline": f"Keep Etsy: it takes {gbp(e100)} of every £100 against {gbp(s100)} on Shopify, "
                                f"but it brought in £{round(e_net / 100):,} of sales",
                    "conditions": [f"Etsy cost {gbp(extra)} more than the same sales would on Shopify. That is only a saving "
                                   "if those buyers would have found and used the Shopify shop instead.",
                                   f"Ellie kept {gbp(e_net - e['fees'])} from Etsy after its fees in September to November.",
                                   "Judge the £3-a-day Etsy Ads trial (£54.00 from 13 Nov) on December's Etsy sales before keeping it."],
                    "figures": ["etsy.per_100", "shopify.per_100", "etsy.extra_cost"]},
        "figures": figures,
        "cant_tell": ["Whether Etsy buyers would have bought from the Shopify shop instead: the records don't link customers across channels",
                      "Postage and packaging per channel: Parcelwise and Kraftbox bill one monthly total for both",
                      "Whether prices differ between Etsy and Shopify for the same item",
                      "Whether the Etsy Ads trial brought extra sales (it ran 13 to 30 Nov only)"],
        "question_for_ellie": {"text": "Do your Etsy buyers come back to the Shopify shop afterwards, or are most of them new to you each time?",
                               "why": f"Etsy's {gbp(extra)} extra cost is only worth cutting if those sales would move to Shopify."},
        "excluded": e["excluded"],
    }


def main():
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(tag_sources(build()), indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()

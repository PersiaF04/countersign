"""Build web/public/data/deal.json from the pack. Run: python -m engine.build"""
import json
from datetime import date, timedelta
from pathlib import Path

from engine.alerts import bluebell_phish
from engine.deal_params import agreement_end
from engine.forecast import deal_inputs, green_cost_per_kg, history, simulate
from engine.inbox import this_week
from engine.offer import parse_offer
from engine.paths import tag_sources
from engine.vat import vat_flag

OUT = Path(__file__).resolve().parent.parent / "web" / "public" / "data" / "deal.json"
ROAST_LOSS = 0.15
END = date(2027, 6, 30)  # forecast end, unless the first payment lands later


def gbp(p: int) -> str:
    s = f"£{abs(p) / 100:,.2f}"
    return "-" + s if p < 0 else s


def fig(id_, label, pence, sources, how):
    return {"id": id_, "label": label, "pence": int(pence), "display": gbp(int(pence)), "sources": sources, "how": how}


def low(dates, series):
    i = series.index(min(series))
    return dates[i], series[i]


class NeedsPerson(ValueError):
    """An offer field failed its check: a person reads the email before any forecast is built (#357)."""


def build() -> dict:
    offer = parse_offer()
    if offer["needs_person"]:
        raise NeedsPerson(f"offer needs a person to read {', '.join(offer['needs_person'])} in {offer['source']['file']}")
    ins = deal_inputs()  # the sample client's manifest (#484)
    price, packaging, files = ins["price"], ins["packaging"], ins["files"]
    h, g = history(), green_cost_per_kg()
    alert = bluebell_phish()
    start = date.fromisoformat(offer["start"])  # the chart reaches the first payment in on the longest terms shown
    end = max(END, start + timedelta(days=max(90, offer["payment_days"])))
    params = dict(kg_per_month=offer["kg_per_month"], price_pence=price["pence"], green_pence=g["pence"],
                  start=start, end=end, deal_end=agreement_end(start, offer["months"]),
                  pack_pence_per_kg=packaging["pence_per_kg"])
    dates, base = simulate(**params, payment_days=offer["payment_days"], roast_loss=ROAST_LOSS, with_deal=False)
    _, deal = simulate(**params, payment_days=offer["payment_days"], roast_loss=ROAST_LOSS)
    _, deal30 = simulate(**params, payment_days=30, roast_loss=ROAST_LOSS)
    low_date, low_pence = low(dates, deal)
    low30_date, low30 = low(dates, deal30)
    dip = round(sum(d["gap"] for d in h["dips"]) / len(h["dips"]))
    extra = max(0, dip - low_pence)
    unit_cost = g["pence"] / (1 - ROAST_LOSS) + packaging["pence_per_kg"]
    bank_src = [{"file": ins["bank"][-1], "row": h["close"]["source"]["row"], "excerpt": "closing balance 30 Nov"}]
    dip_src = [{"file": d["low"]["source"]["file"], "row": d["low"]["source"]["row"],
                "excerpt": f"{d['low']['date']} low {gbp(d['low']['balance'])} vs month end {gbp(d['end']['balance'])}"} for d in h["dips"]]
    bill_src = [{"file": b["source"]["file"], "excerpt": f"{l['kg']:.0f} kg {l['name']} at {gbp(l['unit_pence'])}/kg"}
                for b in g["bills"] for l in b["lines"]]
    figures = [
        fig("bank.close_30nov", "Bank balance 30 Nov", h["close"]["balance"], bank_src, "Last row of the November Thameside statement"),
        fig("bank.mid_month_dip", "Average dip inside the month below month-end", dip, dip_src,
            "For Sep, Oct, Nov: month-end balance minus the lowest balance that month, averaged"),
        fig("cash.low.with_deal", "Lowest balance with the deal (60 days)", low_pence, bank_src + bill_src,
            f"Daily forecast to {end.day} {end:%b %Y}; lowest on {low_date}"),
        fig("cash.low.with_deal_30", "Lowest balance with 30-day terms", low30, bank_src + bill_src,
            f"Same forecast with Steamline paying in 30 days; lowest on {low30_date}"),
        fig("cash.extra_needed", "Extra cash needed to stay above the usual mid-month dip", extra, bank_src + dip_src,
            "Average mid-month dip minus the lowest forecast balance"),
        fig("green.cost_per_kg", "Green coffee cost per kg (Bluebell Sep–Nov)", g["pence"], bill_src,
            f"{gbp(g['net'])} over {g['kg']:.0f} kg on BCI-5478, 5512, 5549"),
        fig("deal.price_per_kg", "Price per kg (Arch Rival wholesale)", price["pence"], [price["source"]], price["how"]),
        fig("deal.cost_per_kg", "Cost per roasted kg (green ÷ (1 − roast loss) + packaging)", round(unit_cost),
            bill_src + [packaging["source"]], f"Roast loss {ROAST_LOSS:.0%} assumed; {packaging['how']}"),
        fig("deal.margin_per_kg", "Margin per kg before labour and energy", round(price["pence"] - unit_cost),
            bill_src + [price["source"]], "Price minus cost per roasted kg"),
        fig("deal.break_even_price", "Break-even price per kg (materials only)", round(unit_cost), bill_src,
            "Lowest price that covers green coffee and packaging"),
        fig("deal.monthly_invoice", "Steamline invoices per month", offer["kg_per_month"] * price["pence"],
            [offer["source"], price["source"]], "kg per month × price per kg"),
    ]
    scenarios = []
    for days in (30, 60, 90):
        for loss in (0.12, 0.15, 0.18, 0.20):
            _, s = simulate(**params, payment_days=days, roast_loss=loss)
            d, p = low(dates, s)
            scenarios.append({"payment_days": days, "roast_loss": loss, "low_pence": p, "low_date": d,
                              "extra_cash_pence": max(0, dip - p), "series": s})
    alerts = []
    if alert:
        alerts.append({**alert, "amount": fig("alert.bci5549", f"{alert['invoice']} due {alert['due']}",
                                              alert["payable_pence"], alert["sources"], "Payable amount on the e-invoice")})
    return {
        "client": ins["client"], "fixture": False,
        "trigger": {"chat_line": "did you see the email?? can I take it?? 😳", "when": "2026-12-01T18:34:00",
                    "source": {"file": files["chat"],
                               "excerpt": "[01/12/2026, 18:34:00] Maya Fernandes: did you see the email?? can I take it?? 😳"},
                    "email": offer["source"]},
        "offer": offer, "inbox": this_week(),
        "alerts": alerts,
        "verdict": {"answer": "yes_only_if", "headline": "Yes, only if Steamline pays in 30 days or Maya raises cash first, and the price can be reviewed",
                    "conditions": [
                        f"30-day terms: lowest balance becomes {gbp(low30)} on {low30_date}. On 60-day terms it is {gbp(low_pence)} on {low_date}.",
                        f"Or {gbp(extra)} of extra cash (a deposit, an overdraft or a loan) in place before the first green coffee bills.",
                        "A price-review clause: the 12-month price is fixed, but Bluebell's price list ends on 31 Dec 2026 and Meridian and Altiplano bill in dollars.",
                        "Hold the Bluebell payment until the bank details are confirmed by phone."],
                    "figures": ["cash.low.with_deal", "cash.low.with_deal_30", "cash.extra_needed"]},
        "series": {"dates": dates, "without_deal": base, "with_deal": deal, "with_deal_30": deal30,
                   "low_point": {"date": low_date, "pence": low_pence, "series": "with_deal"}},
        "figures": figures,
        "scenarios": scenarios,
        "assumptions": [
            {"id": "roast_loss", "label": "Roast weight loss", "value": ROAST_LOSS, "editable": True, "known": False, "note": "Not in the records: asked of Maya"},
            {"id": "green_source", "label": "Green coffee priced at Bluebell's Sep–Nov average", "value": g["pence"], "editable": False, "known": True, "note": "Meridian and Altiplano bill in USD and may cost more"},
            {"id": "trend", "label": "Today's cash trend continues", "value": round(h["drift_per_day"]), "editable": False, "known": True, "note": "Sep–Nov average daily change"},
            {"id": "deliveries", "label": "Weekly deliveries from 11 Jan, invoiced on delivery", "value": 7, "editable": False, "known": False, "note": "Priya asked for a delivery plan"},
        ],
        "cant_tell": ["Whether the roaster and two part-time staff can roast 10x the volume",
                      "Whether Steamline pays on time (no payment history)",
                      "Labour and energy cost per kg, so the margin is before those",
                      "Green coffee prices for 2027"],
        "question_for_maya": {"text": "How much weight does Arch Rival lose in roasting, and how many kilos can you roast in a week?",
                              "why": "Roast loss changes the green coffee you buy for every kilo you sell; capacity decides whether 1,400 kg a month is possible at all."},
        "flags": [
            {"id": "price.expiry", "title": "Fixed price for 12 months, but supplier prices aren't",
             "detail": "Bluebell's agreed price list runs 1 Jul to 31 Dec 2026. Steamline wants one price until January 2028.",
             "rule": {"name": "Bluebell H2 2026 price list", "url": None},
             "sources": [{"file": files["green_price_list"], "page": 1}]},
            {"id": "terms.60", "title": "60-day terms: Maya pays for beans a month before she is paid",
             "detail": "Green coffee is paid in 30 days; Steamline would pay 60 days after each invoice. Payment terms are negotiable; UK law adds statutory interest on late commercial payments.",
             "rule": {"name": "GOV.UK: Late commercial payments", "url": "https://www.gov.uk/late-commercial-payments-interest-debt-recovery"},
             "sources": [offer["source"]]},
            {"id": "cash.dip", "title": "Month-end balances hide a dip of about " + gbp(dip),
             "detail": "Rent, wages and supplier runs land mid-month, so the bank is lowest around the 16th to 19th.",
             "rule": {"name": "Running balance on the Thameside statements", "url": None}, "sources": dip_src},
            {"id": "vat.beans", "title": "No VAT to collect on the beans",
             "detail": "Roasted coffee beans are zero-rated, so the deal adds no VAT cash; packaging VAT is reclaimable.",
             "rule": {"name": "HMRC VFOOD7720: coffee", "url": "https://www.gov.uk/hmrc-internal-manuals/vat-food/vfood7720"},
             "sources": [price["source"]]},
            vat_flag(),
        ],
    }


def main():
    try:
        deal = build()
    except NeedsPerson as e:  # leave the last good deal.json in place and say which field to check
        raise SystemExit(f"{OUT.name} not rebuilt: {e}") from None
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(tag_sources(deal), indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"wrote {OUT}")
    __import__("engine.clients.hughes", fromlist=["main"]).main()  # second client, same engine
    __import__("engine.clients.carter", fromlist=["main"]).main()  # landlord tax set-aside
    __import__("engine.clients.marram_moth", fromlist=["main"]).main()  # Etsy vs Shopify fees
    __import__("engine.clients.jordan_lee", fromlist=["main"]).main()  # 31 January tax bill
    __import__("engine.clients.jordan_receipts", fromlist=["main"]).main()  # receipts chase, second client


if __name__ == "__main__":
    main()

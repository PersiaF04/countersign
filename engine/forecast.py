"""Cash forecast with and without the Steamline deal. All money in pence."""
from datetime import date, timedelta

from engine.bank import read_bank
from engine.sources import read_ubl

BANK = [f"clients/larkhall/bank/2026-{m}.csv" for m in ("09", "10", "11")]
BLUEBELL = [f"clients/larkhall/bills/e-invoices/BCI-{n}.xml" for n in ("5478", "5512", "5549")]
PRICE = {"pence": 1950, "source": {"file": "clients/larkhall/sales-invoices/LCR-1240.pdf", "page": 1},
         "how": "Arch Rival wholesale price per kg on Larkhall's invoice LCR-1240"}
PACKAGING = {"pence_per_kg": 18.2 + 8.4, "source": {"file": "clients/larkhall/price-lists/Pressmark_Price_List_2026_H2.pdf", "page": 1},
             "how": "1 kg valve bag £182 per 1,000 + carton £84 per 100 (assume 10 kg per carton)"}


def history(rows=None):
    """Bank history from rows (read from BANK when not given); dips are per calendar month."""
    if rows is None:
        rows = [r for f in BANK for r in read_bank(f)]
    first = rows[0]
    opening = first["balance"] - first["in"] + first["out"]
    days = (date.fromisoformat(rows[-1]["date"]) - date(2026, 8, 31)).days
    drift = (rows[-1]["balance"] - opening) / days
    dips = []
    months = {}
    for r in rows:
        months.setdefault(r["date"][:7], []).append(r)
    for key, month in months.items():
        low = min(month, key=lambda r: r["balance"])
        dips.append({"month": key, "low": low, "end": month[-1], "gap": month[-1]["balance"] - low["balance"]})
    return {"rows": rows, "opening": opening, "close": rows[-1], "drift_per_day": drift, "dips": dips}


def green_cost_per_kg():
    bills = [read_ubl(f) for f in BLUEBELL]
    kg = sum(l["kg"] for b in bills for l in b["lines"])
    net = sum(l["net_pence"] for b in bills for l in b["lines"])
    return {"pence": round(net / kg), "kg": kg, "net": net, "bills": bills}


def simulate(*, kg_per_month, payment_days, price_pence, roast_loss, green_pence, pack_pence_per_kg,
             start=date(2027, 1, 11), end=date(2027, 6, 30), supplier_days=30, with_deal=True, rows=None, deal_end=None):
    h = history(rows)
    day, bal = date(2026, 12, 1), h["close"]["balance"]
    flows = {}
    if with_deal:
        kg_week = kg_per_month * 12 / 52
        d = start
        while d <= min(end, deal_end or end):  # deal_end: last day of the agreement
            invoice = round(kg_week * price_pence)
            flows[d + timedelta(days=payment_days)] = flows.get(d + timedelta(days=payment_days), 0) + invoice
            green = round(kg_week / (1 - roast_loss) * green_pence)
            pay_green = d - timedelta(days=7) + timedelta(days=supplier_days)
            flows[pay_green] = flows.get(pay_green, 0) - green
            pay_pack = d + timedelta(days=supplier_days)
            flows[pay_pack] = flows.get(pay_pack, 0) - round(kg_week * pack_pence_per_kg)
            d += timedelta(days=7)
    dates, series = [], []
    while day <= end:
        bal += h["drift_per_day"] + flows.get(day, 0)
        dates.append(day.isoformat())
        series.append(round(bal))
        day += timedelta(days=1)
    return dates, series

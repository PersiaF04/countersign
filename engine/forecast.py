"""Cash forecast with and without the Steamline deal. All money in pence."""
from datetime import date, timedelta

from engine.bank import read_bank
from engine.paths import PACK, client_paths, sample_client_dir
from engine.sources import read_ubl


def deal_inputs(client_dir=None) -> dict:
    """The sample deal's files from its client's manifest (#484; default the sample client): bank statements
    (bank_csv), green-coffee e-invoices (ubl_lines), the invoice cash_forecast's `price` param names, and the
    packaging price list (`files`). Statements are taken in file-name (month) order, whatever the manifest's order."""
    from engine.deal_params import parse_invoice_pdf
    p = client_paths(client_dir or sample_client_dir())
    params = next(c.get("params", {}) for c in p["manifest"]["checks"] if c["check"] == "cash_forecast")
    inv, item = params["price"]["invoice"], params["price"]["item"]
    price_file = next(f for f in p["evidence"]["invoice_pdf"] if f.rsplit("/", 1)[-1] == f"{inv}.pdf")
    hit = [f["unit_pence"] for f, _, _ in parse_invoice_pdf(PACK / price_file)
           if f["invoice"] == inv and item.lower() in f["item"].lower()]
    if len(hit) != 1:
        raise ValueError(f"{len(hit)} lines naming {item!r} on {inv}")
    return {"client": p["manifest"]["id"], "files": p["files"],
            "bank": sorted(p["evidence"]["bank_csv"], key=lambda f: f.rsplit("/", 1)[-1]), "green_bills": p["evidence"]["ubl_lines"],
            "price": {"pence": hit[0], "source": {"file": price_file, "page": 1},
                      "how": f"{item} wholesale price per kg on {p['manifest']['name'].split()[0]}'s invoice {inv}"},
            "packaging": {"pence_per_kg": 18.2 + 8.4, "source": {"file": p["files"]["packaging_price_list"], "page": 1},
                          "how": "1 kg valve bag £182 per 1,000 + carton £84 per 100 (assume 10 kg per carton)"}}


def history(rows=None):
    """Bank history from rows (read from the sample client's bank_csv evidence when not given); dips are per month."""
    if rows is None:
        rows = [r for f in deal_inputs()["bank"] for r in read_bank(f)]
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


def green_cost_per_kg(paths=None):
    bills = [read_ubl(f) for f in (paths or deal_inputs()["green_bills"])]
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

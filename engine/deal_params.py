"""Deal inputs for the cash forecast, derived from the client's evidence rows (issue #202).
The manifest names where each comes from; every derived number keeps the rows it was read from."""
import re
from calendar import monthrange
from datetime import date, timedelta
from pathlib import Path

from engine.offer import offer_terms
from engine.sources import money_pence, read_ubl
from engine.suppliers import pdf_lines


def parse_ubl_lines(path) -> list:
    """One document row per UBL e-invoice line: {invoice, date, item, kg, net_pence}; locator is the line number."""
    b = read_ubl(str(Path(path).resolve()))
    return [({"invoice": b["id"], "date": b["issue"], "item": ln["name"], "kg": ln["kg"], "net_pence": ln["net_pence"]},
             n, f"{b['id']} {ln['kg']:g} kg {ln['name']} at {ln['unit_pence'] / 100:.2f}/kg net {ln['net_pence'] / 100:.2f}")
            for n, ln in enumerate(b["lines"], start=1)]


def parse_invoice_pdf(path) -> list:
    """One document row per line of a sales-invoice PDF (description, "<n> kg", unit price): {invoice, item, unit_pence};
    locator is the unit price's page and line."""
    lines = pdf_lines(str(Path(path).resolve()))
    texts = [ln["text"] for ln in lines]
    number = texts[texts.index("Number") + 1]
    out = []
    for item, qty, unit in zip(lines, lines[1:], lines[2:]):
        if re.fullmatch(r"\d+(\.\d+)? kg", qty["text"]):
            pence = money_pence(re.sub(r"[^\d.]", "", unit["text"]))
            out.append(({"invoice": number, "item": item["text"], "unit_pence": pence},
                        f"p{unit['page']}l{unit['line']}", f"{item['text']} {qty['text']} {pence / 100:.2f}"))
    return out


def _src(r) -> dict:
    return {"file_id": r.file_id, "row": r.locator, "excerpt": r.excerpt}


def green_cost(rows, item: str, last: int) -> dict:
    """Weighted average net cost per kg over the last `last` e-invoices with a line naming `item`."""
    lines = [r for r in rows if r.kind == "document" and "kg" in r.fields and item.lower() in r.fields["item"].lower()]
    invoices = sorted({(r.fields["date"], r.fields["invoice"]) for r in lines})[-last:]
    use = [r for r in lines if (r.fields["date"], r.fields["invoice"]) in invoices]
    if not use:
        raise ValueError(f"no e-invoice line naming {item!r}")
    kg, net = sum(r.fields["kg"] for r in use), sum(r.fields["net_pence"] for r in use)
    return {"pence": round(net / kg), "kg": kg, "net_pence": net, "sources": [_src(r) for r in use]}


def price(rows, invoice: str, item: str) -> dict:
    """Unit price per kg of `item` on the sales invoice `invoice`."""
    hit = [r for r in rows if r.kind == "document" and r.fields.get("invoice") == invoice and "unit_pence" in r.fields
           and item.lower() in r.fields["item"].lower()]
    if len(hit) != 1:
        raise ValueError(f"{len(hit)} lines naming {item!r} on {invoice}")
    return {"pence": hit[0].fields["unit_pence"], "sources": [_src(hit[0])]}


def offer(rows, sender: str) -> dict:
    """Terms from the one message from `sender`; any field that fails its check stops the run for a person."""
    msgs = [r for r in rows if r.kind == "message" and r.fields.get("from") == sender]
    if len(msgs) != 1:
        raise ValueError(f"{len(msgs)} messages from {sender!r}, expected 1")
    o = offer_terms(msgs[0].fields["text"], _src(msgs[0]), msgs[0].fields["date"])
    if o["needs_person"]:
        raise ValueError(f"offer from {sender!r} needs a person: {', '.join(o['needs_person'])}")
    return {k: o[k] for k in ("kg_per_month", "start", "payment_days", "months")} | {"checks": o["checks"]}


def agreement_end(start: date, months: int) -> date:
    """The last day of an agreement of `months` from `start`: deliveries stop then."""
    y, m = divmod(start.month - 1 + months, 12)
    return date(start.year + y, m + 1, min(start.day, monthrange(start.year + y, m + 1)[1])) - timedelta(days=1)


def derive(rows, params: dict) -> tuple[dict, dict]:
    """simulate() keywords from `params`, where `green`, `price` and `offer` reference evidence; plus the inputs used."""
    p = {k: v for k, v in params.items() if k not in ("green", "price", "offer")}
    inputs = {"green": green_cost(rows, **params["green"]), "price": price(rows, **params["price"]),
              "offer": offer(rows, **params["offer"])}
    o = inputs["offer"]
    start = date.fromisoformat(o["start"])
    deal_end = agreement_end(start, o["months"])
    first_paid = start + timedelta(days=o["payment_days"])  # the horizon always reaches the first payment in (#357)
    p.update(green_pence=inputs["green"]["pence"], price_pence=inputs["price"]["pence"], kg_per_month=o["kg_per_month"],
             payment_days=o["payment_days"], start=start, end=max(date.fromisoformat(p["end"]), first_paid),
             deal_end=deal_end)
    return p, inputs

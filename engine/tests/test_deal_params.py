"""Deal inputs derived from evidence rows (#202): weighted green cost over the last N bills; a failed offer field stops."""
from datetime import date

import pytest

from engine.deal_params import derive, green_cost, offer
from engine.evidence import Row
from engine.offer import offer_terms


def doc(invoice, day, kg, net):
    return Row("f", "c", "document", {"invoice": invoice, "date": day, "item": "X Green Coffee", "kg": kg, "net_pence": net},
               f"f-{invoice}", "h", 1, invoice)


def test_green_cost_is_weighted_over_the_last_invoices():
    rows = [doc("A", "2026-08-01", 100, 50_000), doc("B", "2026-09-01", 300, 240_000), doc("C", "2026-10-01", 100, 100_000)]
    g = green_cost(rows, item="green coffee", last=2)
    assert (g["pence"], g["kg"]) == (850, 400) and [s["file_id"] for s in g["sources"]] == ["f-B", "f-C"]


def msg(text):
    return Row("f", "c", "message", {"from": "S", "date": "2026-12-01", "text": text}, "f-m", "h", "m@x", text)


TERMS = "a price fixed for the year. Reply by 11 December?"


def test_offer_dates_use_a_written_year_and_the_agreement_ends_deliveries():
    o = offer([msg(f"about 1,400 kg a month from 11 January 2028. Our terms are 60 days, a 12-month agreement, {TERMS}")], "S")
    assert o["start"] == "2028-01-11"
    price = Row("f", "c", "document", {"invoice": "I", "item": "Blend", "unit_pence": 1950}, "f-p", "h", "p1l1", "")
    rows = [doc("A", "2026-09-01", 100, 80_000), price,
            msg(f"about 1,400 kg a month from 11 January. Our terms are 60 days, a 3-month agreement, {TERMS}")]
    p, _ = derive(rows, {"end": "2027-06-30", "green": {"item": "green", "last": 3}, "price": {"invoice": "I", "item": "blend"},
                         "offer": {"sender": "S"}})
    assert (p["start"], p["deal_end"], p["green_pence"], p["price_pence"]) == (date(2027, 1, 11), date(2027, 4, 10), 800, 1950)


def test_a_late_forward_keeps_the_original_dates_and_durations_are_not_deadlines():
    text = ("---------- Forwarded message ---------\nDate: Tue, 1 Dec 2026 at 16:52\nabout 1,400 kg a month from 11 January."
            " We cannot shorten payment by 30 days. Our terms are 60 days, a 12-month agreement, " + TERMS)
    late = Row("f", "c", "message", {"from": "S", "date": "2027-01-12", "text": text}, "f-m", "h", "m@x", text)
    assert (offer([late], "S")["start"], offer_terms(text, {}, "2027-01-12")["reply_by"]) == ("2027-01-11", "2026-12-11")


def test_offer_with_a_field_failing_its_check_needs_a_person():
    text = f"about 1,400 kg a month from 11 January. Our terms are 400 days from invoice, a 12-month agreement, {TERMS}"
    with pytest.raises(ValueError, match="needs a person: payment_days$"):
        offer([msg(text)], sender="S")


def test_a_quoted_older_date_line_is_not_the_offers_send_date():
    text = (f"about 1,400 kg a month from 11 January. Our terms are 60 days, a 12-month agreement, {TERMS}\n\n"
            "> Date: Mon, 3 Mar 2025 at 09:00\n> our earlier note")  # a fresh offer quoting an old email
    assert offer_terms(text, {}, "2026-12-01")["start"] == "2027-01-11"
    crlf = ("---------- Forwarded message ---------\r\nDate: Tue, 1 Dec 2026 at 16:52\r\n\r\n"
            f"about 1,400 kg a month from 11 January. {TERMS}")  # a late CRLF forward keeps the original's date
    assert offer_terms(crlf, {}, "2027-01-12")["start"] == "2027-01-11"


def test_the_horizon_reaches_the_first_payment():
    price = Row("f", "c", "document", {"invoice": "I", "item": "Blend", "unit_pence": 1950}, "f-p", "h", "p1l1", "")
    rows = [doc("A", "2026-09-01", 100, 80_000), price,
            msg(f"about 1,400 kg a month from 11 January. Our terms are 60 days, a 12-month agreement, {TERMS}")]
    p, _ = derive(rows, {"end": "2027-02-01", "green": {"item": "green", "last": 3}, "price": {"invoice": "I", "item": "blend"},
                         "offer": {"sender": "S"}})
    assert p["end"] == date(2027, 3, 12)  # 11 Jan + 60 days, past the 1 Feb end asked for


def test_the_deal_chart_reaches_the_first_payment_on_the_longest_terms(monkeypatch):
    import engine.build as b
    late = {**b.parse_offer(), "start": "2027-06-01"}
    monkeypatch.setattr(b, "parse_offer", lambda: late)
    d = b.build()
    assert d["series"]["dates"][-1] == "2027-08-30" and len(d["scenarios"][-1]["series"]) == len(d["series"]["dates"])
    assert "Daily forecast to 30 Aug 2027" in next(f["how"] for f in d["figures"] if f["id"] == "cash.low.with_deal")
    monkeypatch.setattr(b, "parse_offer", lambda: {**late, "months": 1})  # deliveries stop when the agreement ends
    short = b.build()["series"]
    assert short["with_deal"][-1] > d["series"]["with_deal"][-1]  # no bills for July deliveries after a June-only deal


def test_build_reports_an_unread_start_and_keeps_deal_json(monkeypatch, tmp_path):
    import engine.build as b
    text = f"about 1,400 kg a month from next January. Our terms are 60 days, a 12-month agreement, {TERMS}"
    monkeypatch.setattr(b, "parse_offer", lambda: {**offer_terms(text, {}, "2026-12-01"), "source": {"file": "o.eml"}})
    monkeypatch.setattr(b, "OUT", tmp_path / "deal.json")
    with pytest.raises(SystemExit, match=r"deal\.json not rebuilt: offer needs a person to read start in o\.eml"):
        b.main()
    assert not (tmp_path / "deal.json").exists()

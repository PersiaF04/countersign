from engine.offer import STEAMLINE, parse_offer


def test_steamline_offer_fields():
    o = parse_offer()
    assert (o["kg_per_month"], o["payment_days"], o["months"]) == (1400, 60, 12)
    assert (o["start"], o["reply_by"], o["price_fixed"]) == ("2027-01-11", "2026-12-11", True)
    assert o["needs_person"] == [] and all(c["ok"] for c in o["checks"])
    assert o["source"] == {"file": STEAMLINE, "message_id": "<fwd-steamline-20261201@larkhallcoffee.test>"}

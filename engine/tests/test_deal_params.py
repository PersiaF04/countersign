"""Deal inputs derived from evidence rows (#202): weighted green cost over the last N bills; a failed offer field stops."""
import pytest

from engine.deal_params import green_cost, offer
from engine.evidence import Row


def doc(invoice, day, kg, net):
    return Row("f", "c", "document", {"invoice": invoice, "date": day, "item": "X Green Coffee", "kg": kg, "net_pence": net},
               f"f-{invoice}", "h", 1, invoice)


def test_green_cost_is_weighted_over_the_last_invoices():
    rows = [doc("A", "2026-08-01", 100, 50_000), doc("B", "2026-09-01", 300, 240_000), doc("C", "2026-10-01", 100, 100_000)]
    g = green_cost(rows, item="green coffee", last=2)
    assert (g["pence"], g["kg"]) == (850, 400) and [s["file_id"] for s in g["sources"]] == ["f-B", "f-C"]


def test_offer_with_a_field_failing_its_check_needs_a_person():
    text = "We'd need about 1,400 kg a month from 11 January. Our terms are 400 days from invoice, a 12-month agreement and a price fixed for the year. Reply by 11 December?"
    rows = [Row("f", "c", "message", {"from": "S", "date": "2026-12-01", "text": text}, "f-m", "h", "m@x", text)]
    with pytest.raises(ValueError, match="needs a person: payment_days$"):
        offer(rows, sender="S")

from engine.paths import PACK
from engine.clients.jordan_receipts import build


def test_queried_payments_and_what_came_back():
    d = build()
    by = {i["supplier"]: i for i in d["items"]}
    assert d["client"] == "jordan-lee" and d["checks"]["receipt_attached"] == [8, 11]
    assert d["missing"] == ["£23.14", "£49.00", "£89.00"]
    spl = by["SPLINECRAFT ASSETS (SPL-4510)"]
    assert spl["status"] == "ready" and spl["foreign"]["amount"] == 3200 and spl["amount"]["pence"] == 2378
    assert spl["intake"]["received"] == {"via": "email", "when": "2026-12-01", "source": spl["receipt"]["read"]["source"]}
    assert spl["intake"]["matched"] and spl["receipt"]["read"]["source"]["attachment"] == "Splinecraft_SPL-4510.pdf"
    assert spl["receipt"]["read"]["currency"] == "USD"
    assert {i["intake"]["received"] is None for i in d["items"] if i["status"] == "missing"} == {True}
    assert all(i["date"] <= "2026-11-27" for i in d["items"])  # RFG-9211 on 28 Nov came after the ask


def test_every_attachment_is_accounted_for():
    d = build()
    used = [i["receipt"]["read"]["source"]["attachment"] for i in d["items"] if i["receipt"]]
    assert len(used) + len(d["received_unmatched"]) == 14  # "I have attached the 14 receipts I could find."
    assert {u["why"] for u in d["received_unmatched"]} == {"already on file"}


def test_sources_exist():
    for i in build()["items"]:
        for s in i["amount"]["sources"] + [i["intake"]["asked"]["source"]]:
            assert (PACK / s["file"]).is_file()

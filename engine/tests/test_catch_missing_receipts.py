from engine.catches.missing_receipts import missing_alert, missing_receipts, similar
from engine.receipts import queries, receipt_pdfs, statement_lines, whatsapp_receipts


def larkhall():
    """Tom's queried statement lines and every receipt Larkhall sent, from the existing loaders."""
    lines, bank = statement_lines(), []
    for q in queries():
        word = q["supplier"].split()[-1].upper()
        ln = next(ln for ln in lines if ln["pence"] == q["amount"] and ln["date"] == q["date"] and word in ln["text"])
        bank.append({"date": ln["date"], "pence": ln["pence"], "payee": ln["text"], "source": ln["source"]})
    docs = [{"date": r["read"].get("date"), "pence": r["read"]["pence"], "supplier": r["read"]["supplier"],
             "source": r["read"]["source"]} for r in receipt_pdfs() + whatsapp_receipts()]
    return bank, docs


def test_larkhall_four_missing_known_answer():
    bank, docs = larkhall()
    missing = missing_receipts(bank, docs, exclude=(r"\bATM\b",))
    assert [m["pence"] for m in missing] == [8400, 8280, 14400, 9240]
    alert = missing_alert(missing, name="Larkhall")
    assert alert["id"] == "receipts.missing" and alert["severity"] == "amber" and alert["pence"] == 40320
    assert "£403.20" in alert["title"] and alert["sources"] == [m["source"] for m in missing]
    assert alert["sources"][0] == {"file": "clients/larkhall/bank/2026-10.csv", "row": 7}


def line(d, pence, payee="Acme Supplies"):
    return {"date": d, "pence": pence, "payee": payee, "source": {"file": "b.csv", "row": d}}


def doc(d, pence, supplier="ACME SUPPLIES LTD"):
    return {"date": d, "pence": pence, "supplier": supplier, "source": {"file": "r.pdf", "page": 1}}


def test_exact_match_within_three_days_is_not_missing():
    assert missing_receipts([line("2026-10-01", 1000)], [doc("2026-10-04", 1000)]) == []


def test_off_by_a_penny_is_missing():
    assert len(missing_receipts([line("2026-10-01", 1000)], [doc("2026-10-01", 1001)])) == 1


def test_four_days_apart_is_missing():
    assert len(missing_receipts([line("2026-10-01", 1000)], [doc("2026-10-05", 1000)])) == 1


def test_different_supplier_is_missing():
    assert len(missing_receipts([line("2026-10-01", 1000)], [doc("2026-10-01", 1000, "Royal Mail")])) == 1


def test_one_document_cannot_cover_two_lines_closest_date_wins():
    out = missing_receipts([line("2026-10-01", 1000), line("2026-10-03", 1000)], [doc("2026-10-04", 1000)])
    assert [m["date"] for m in out] == ["2026-10-01"]


def test_min_pence_and_exclusions():
    lines = [line("2026-10-01", 2400), line("2026-10-02", 5000, "CARD FEE"), line("2026-10-03", 5000)]
    out = missing_receipts(lines, [], min_pence=2500, exclude=("card fee",))
    assert [m["date"] for m in out] == ["2026-10-03"]
    assert missing_alert([], name="A") is None


def test_undated_document_matches_on_amount_and_supplier():
    assert missing_receipts([line("2026-10-01", 1000)], [doc(None, 1000)]) == []
    assert similar("CARD 1234 LONDON DIRECT ONLINE", "London Direct") and not similar("12 34", "Acme")


def test_equal_payments_are_paired_so_every_line_has_its_receipt():
    """#369: closest-first gives the 6th to the 5th and strands the 8th; an optimal matching pairs 5th-3rd, 8th-6th."""
    lines = [line("2026-03-05", 41_234), line("2026-03-08", 41_234)]
    assert missing_receipts(lines, [doc("2026-03-06", 41_234), doc("2026-03-03", 41_234)]) == []
    assert [m["date"] for m in missing_receipts(lines, [doc("2026-03-06", 41_234)])] == ["2026-03-08"]

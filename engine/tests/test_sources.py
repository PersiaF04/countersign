from engine.sources import money_pence, read_eml, read_ubl


def test_money_pence():
    assert money_pence("4324.00") == 432_400 and money_pence("12.5") == 1250 and money_pence(" 7 ") == 700


def test_read_ubl_bci5549():
    b = read_ubl("clients/larkhall/bills/e-invoices/BCI-5549.xml")
    assert (b["id"], b["due"], b["payable_pence"]) == ("BCI-5549", "2026-12-09", 432_400)
    assert (b["sort_code"], b["account"]) == ("12-35-10", "81002345")


def test_read_eml_bank_update():
    m = read_eml("clients/larkhall/email/2026-11-20_1018_bluebell_bank_update.eml")
    assert m["domain"] == "bluebell-coffee.test"
    assert m["message_id"] == "<bank-update-20261120@bluebell-coffee.test>"

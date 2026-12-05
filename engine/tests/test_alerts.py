from engine.alerts import bluebell_phish


def test_bluebell_phish_known_answer():
    a = bluebell_phish()
    assert a["invoice"] == "BCI-5549" and a["payable_pence"] == 432_400 and a["amount"]["display"] == "£4,324.00"
    assert a["sender_domain"] == "bluebell-coffee.test" and a["known_domains"] == ["bluebellcoffee.test"]
    assert a["new_account"] == "12-39-99 99887766" and a["known_accounts"] == ["12-35-10 81002345"]
    assert a["payment_held"] is True

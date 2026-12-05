from engine.bank import read_bank


def test_30_nov_closing_balance():
    rows = read_bank("clients/larkhall/bank/2026-11.csv")
    assert rows[-1]["balance"] == 2_077_962  # £20,779.62


def test_pilgrim_remittance_row():
    rows = read_bank("clients/larkhall/bank/2026-11.csv")
    hit = [r for r in rows if r["in"] == 221_720]
    assert hit and hit[0]["source"]["row"] == 17 and "PILGRIM" in hit[0]["description"]

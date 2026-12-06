import pytest

from engine.bank import read_bank
from engine.bank_profiles import UnknownLayout, amount, detect, detect_file, parse, parse_bank_csv_any
from engine.paths import PACK

SIGNED = (b"\xef\xbb\xbfDate,Description,Amount,Balance\r\n"
          b'03/11/2026,CARD PAYMENT CAFE SUPPLIES,-42.10,"1,957.90"\r\n'
          b'04/11/2026,FASTER PAYMENT RECEIVED,"1,250.00","3,207.90"\r\n'
          b'05/11/2026,DIRECT DEBIT INSURANCE,(12.34),"3,195.56"\r\n'
          b',Closing balance,,"3,195.56"\r\n')
PAID = (b"Account name,SYNTHETIC TRADING LTD\nSort code,00-00-00\n\n"
        b"Date,Type,Details,Paid out,Paid in,Balance\n"
        b"01 Nov 2026,DEB,STATIONERY ORDER,\xa318.99,,981.01\n"
        b"02 Nov 2026,CR,CLIENT INVOICE 1042,,\xa3600.00,1581.01\n"
        b"Total (2 transactions),,,18.99,600.00,\n")
CRDR = "Posting Date,Narrative,Value\n2026-11-10,“RENT”,950.00 DR\n2026-11-11,REFUND,25.5 CR\n".encode()


def _file(tmp_path, data):
    (tmp_path / "s.csv").write_bytes(data)
    return tmp_path / "s.csv"


@pytest.mark.parametrize("month", ["2026-09", "2026-10", "2026-11"])
def test_sample_pack_parses_identically_to_bank_py(month):
    rel = f"clients/larkhall/bank/{month}.csv"
    assert detect_file(PACK / rel)["id"] == "format-a"
    assert parse(PACK / rel, name=rel) == read_bank(rel)


def test_signed_amount_with_bom_brackets_and_trailing_summary(tmp_path):
    rows = parse(_file(tmp_path, SIGNED))
    assert [(r["date"], r["out"], r["in"], r["balance"]) for r in rows] == [
        ("2026-11-03", 4210, 0, 195790), ("2026-11-04", 0, 125000, 320790), ("2026-11-05", 1234, 0, 319556)]
    assert rows[0]["description"] == "CARD PAYMENT CAFE SUPPLIES" and rows[0]["source"]["row"] == 2


def test_paid_out_paid_in_after_preamble(tmp_path):
    rows = parse(_file(tmp_path, PAID))
    assert [(r["date"], r["type"], r["out"], r["in"], r["source"]["row"]) for r in rows] == [
        ("2026-11-01", "DEB", 1899, 0, 5), ("2026-11-02", "CR", 0, 60000, 6)]


def test_cr_dr_suffix_utf8_without_bom_and_evidence_adapter(tmp_path):
    rows = parse(_file(tmp_path, CRDR))
    assert [(r["date"], r["out"], r["in"], r["balance"]) for r in rows] == [
        ("2026-11-10", 95000, 0, None), ("2026-11-11", 0, 2550, None)]
    (fields, line, excerpt), _ = parse_bank_csv_any(_file(tmp_path, CRDR))
    assert line == 2 and excerpt == "2026-11-10,“RENT”,950.00 DR"
    assert fields == {k: v for k, v in rows[0].items() if k != "source"}


def test_amount_forms():
    assert [amount(t) for t in ["(12.34)", "12.34 DR", "12.34CR", "£-0.50", "1,234.5", ""]] == [
        -1234, -1234, 1234, -50, 123450, 0]
    assert amount("1.234,56", decimal=",") == 123456


def test_unknown_header_lists_the_headers(tmp_path):
    p = _file(tmp_path, b"When,What,How much\n01/11/2026,THING,1.00\n")
    with pytest.raises(UnknownLayout) as e:
        parse(p)
    assert e.value.headers == ["When", "What", "How much"] and "How much" in str(e.value)
    assert detect(["When", "What"]) is None


def test_a_profile_footers_label_ends_the_statement(tmp_path):
    p = _file(tmp_path, CRDR + b"Grand Total,,924.50 DR\n")
    with pytest.raises(ValueError, match="line 4 has a date 'Grand Total'"):  # not a built-in label: fails safe
        parse(p)
    profile = {**detect_file(p), "footers": ["  GRAND TOTAL ", ""]}  # matched case-blind; blanks ignored
    assert [r["description"] for r in parse(p, profile)] == ["“RENT”", "REFUND"]
    with pytest.raises(ValueError, match="line 3"):  # a blank label must not excuse every bad date
        parse(_file(tmp_path, CRDR.replace(b"2026-11-11", b"soon")), profile)


def test_undated_mid_file_or_bad_trailing_date_is_an_error(tmp_path):
    with pytest.raises(ValueError, match="line 2"):
        parse(_file(tmp_path, CRDR.replace(b"2026-11-10", b"soon")))
    with pytest.raises(ValueError, match="line 3"):
        parse(_file(tmp_path, CRDR.replace(b"2026-11-11", b"O2O6-11-11")))


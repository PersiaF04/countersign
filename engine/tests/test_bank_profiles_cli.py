import json

import pytest

from engine.bank_profiles import load_profiles, validate_profile
from engine.bank_profiles_cli import main

CSV = b"Posted,Memo,Value\n03/10/2026,LONDON DIRECT,-47.99\n04/10/2026,CLIENT 1042,600.00\n"
MAPPING = {"id": "test-bank", "match": ["Posted", "Memo", "Value"], "date": {"column": "Posted", "format": "%d/%m/%Y"},
           "amount": {"column": "Value"}, "description": "Memo"}


def run(capsys, *argv):
    code = main([str(a) for a in argv])
    return code, json.loads(capsys.readouterr().out)


def test_unknown_layout_then_saved_mapping_parses_for_that_firm_only(tmp_path, capsys):
    (tmp_path / "s.csv").write_bytes(CSV)
    firm_a, firm_b = tmp_path / "firm-a", tmp_path / "firm-b"
    code, out = run(capsys, "inspect", "--file", tmp_path / "s.csv", "--firm-dir", firm_a)
    assert code == 0 and out == {"unknown": True, "headers": ["Posted", "Memo", "Value"],
                                 "sample_rows": [["03/10/2026", "LONDON DIRECT", "-47.99"], ["04/10/2026", "CLIENT 1042", "600.00"]]}
    assert run(capsys, "save", "--firm-dir", firm_a, f"--profile={json.dumps(MAPPING)}") == (0, {"profile": MAPPING, "origin": "firm"})
    code, out = run(capsys, "inspect", "--file", tmp_path / "s.csv", "--firm-dir", firm_a)
    assert (code, out["origin"], out["rows"], out["profile"]["id"]) == (0, "firm", 2, "test-bank")
    assert run(capsys, "inspect", "--file", tmp_path / "s.csv", "--firm-dir", firm_b)[1]["unknown"] is True


def test_a_fit_that_cannot_parse_is_refused(tmp_path, capsys):
    (tmp_path / "s.csv").write_bytes(CSV.replace(b"03/10/2026", b"2026-10-03"))
    run(capsys, "save", "--firm-dir", tmp_path, f"--profile={json.dumps(MAPPING)}")
    code, out = run(capsys, "inspect", "--file", tmp_path / "s.csv", "--firm-dir", tmp_path, "--name=oct.csv")
    assert code == 2 and out["error"].startswith("oct.csv: line 2 has a date")


def test_save_refuses_a_builtin_id_and_bad_json(tmp_path, capsys):
    assert run(capsys, "save", "--firm-dir", tmp_path, f"--profile={json.dumps({**MAPPING, 'id': 'format-a'})}")[0] == 3
    assert run(capsys, "save", "--firm-dir", tmp_path, "--profile={") == (2, {"error": "profile: not JSON"})
    assert not list(tmp_path.glob("*.json"))


@pytest.mark.parametrize("change, field", [
    ({"id": "../x"}, "id"), ({"match": []}, "match"), ({"match": ["A", "A"]}, "match"), ({"extra": 1}, "profile"),
    ({"description": "Narrative"}, "description"), ({"amount": {"debit": "Value"}}, "amount"),
    ({"date": {"column": "Posted", "format": "%Y"}}, "date.format"), ({"skip_rows": True}, "skip_rows"),
    ({"encoding": "utf-16"}, "encoding"), ({"balance": "Balance"}, "balance"),
])
def test_validate_names_the_bad_field(change, field):
    with pytest.raises(ValueError, match=f"^{field}: "):
        validate_profile({**MAPPING, **change})


def test_every_builtin_profile_passes_the_schema():
    for p in load_profiles():
        assert validate_profile(p) is p


def test_saved_mapping_wins_a_tie_reads_a_deep_preamble_and_utf8_headers(tmp_path, capsys):
    """Devin Review on #468: a firm's correction beats an equally specific built-in; skip_rows up to 20; UTF-8 names."""
    fix = {"id": "us-dates", "match": ["Date", "Description", "Amount", "Balance"], "date": {"column": "Date", "format": "%m/%d/%Y"},
           "amount": {"column": "Amount"}, "description": "Description", "balance": "Balance"}
    deep = {**MAPPING, "id": "deep", "skip_rows": 12}
    utf8 = {**MAPPING, "id": "utf8", "match": ["Posted", "Libellé", "Value"], "description": "Libellé"}
    for p in (fix, deep, utf8):
        assert run(capsys, "save", "--firm-dir", tmp_path, f"--profile={json.dumps(p)}")[0] == 0
    files = {"us.csv": b"Date,Description,Amount,Balance\n10/31/2026,CAFE,-4.10,10.00\n",
             "uk.csv": b"Date,Description,Amount,Balance\n31/10/2026,CAFE,-4.10,10.00\n",
             "deep.csv": b"x\n" * 12 + CSV, "utf8.csv": CSV.replace(b"Memo", "Libellé".encode())}
    for name, data in files.items():
        (tmp_path / name).write_bytes(data)
    found = [run(capsys, "inspect", "--file", tmp_path / n, "--firm-dir", tmp_path)[1] for n in files]
    assert [(f["profile"]["id"], f["rows"]) for f in found] == [("us-dates", 1), ("signed-amount", 1), ("deep", 2), ("utf8", 2)]


def test_a_header_matches_only_in_the_profiles_own_encoding(tmp_path, capsys):
    """Devin Review on #468: a cp1252 mapping must not claim a UTF-8 export it would then fail to parse."""
    cp = {**MAPPING, "id": "cp", "match": ["Posted", "Libellé", "Value"], "description": "Libellé", "encoding": "cp1252"}
    run(capsys, "save", "--firm-dir", tmp_path, f"--profile={json.dumps(cp)}")
    (tmp_path / "s.csv").write_bytes(CSV.replace(b"Memo", "Libellé".encode()))
    code, out = run(capsys, "inspect", "--file", tmp_path / "s.csv", "--firm-dir", tmp_path)
    assert (code, out["unknown"], out["headers"]) == (0, True, ["Posted", "Libellé", "Value"])
    (tmp_path / "s.csv").write_bytes(CSV.replace(b"Memo", "Libellé".encode("cp1252")))
    assert run(capsys, "inspect", "--file", tmp_path / "s.csv", "--firm-dir", tmp_path)[1]["profile"]["id"] == "cp"

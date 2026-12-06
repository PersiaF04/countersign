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

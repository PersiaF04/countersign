import json

import pytest

from engine.bank_profiles import load_profiles, validate_profile
from engine.tests.test_bank_profiles_cli import CSV, MAPPING, run


def test_a_saved_mapping_is_written_for_the_firm_and_the_same_layout_then_parses(tmp_path, capsys):
    (tmp_path / "s.csv").write_bytes(CSV)
    firm = tmp_path / "firm-a"
    assert run(capsys, "save", "--firm-dir", firm, f"--profile={json.dumps(MAPPING)}") == (0, {"profile": MAPPING, "origin": "firm"})
    assert json.loads((firm / "test-bank.json").read_text(encoding="utf-8")) == MAPPING
    assert run(capsys, "inspect", "--file", tmp_path / "s.csv", "--firm-dir", firm)[1]["origin"] == "firm"


def test_save_refuses_a_builtin_id_bad_json_and_a_missing_folder(tmp_path, capsys):
    assert run(capsys, "save", "--firm-dir", tmp_path, f"--profile={json.dumps({**MAPPING, 'id': 'format-a'})}")[0] == 3
    assert run(capsys, "save", "--firm-dir", tmp_path, "--profile={") == (2, {"error": "profile: not JSON"})
    assert run(capsys, "save", f"--profile={json.dumps(MAPPING)}") == (2, {"error": "--firm-dir required"})
    assert not list(tmp_path.glob("*.json"))


@pytest.mark.parametrize("change, field", [
    ({"id": "../x"}, "id"), ({"match": []}, "match"), ({"match": ["A", "A"]}, "match"), ({"extra": 1}, "profile"),
    ({"description": "Narrative"}, "description"), ({"amount": {"debit": "Value"}}, "amount"),
    ({"date": {"column": "Posted", "format": "%Y"}}, "date.format"), ({"skip_rows": True}, "skip_rows"),
    ({"skip_rows": 21}, "skip_rows"), ({"encoding": "utf-16"}, "encoding"), ({"balance": "Balance"}, "balance"),
    ({"match": [" " + c for c in MAPPING["match"]]}, "match"),  # #492 review: detect() trims headers, so a padded name never fits
    ({"date": {**MAPPING["date"], "format": "%d/%m/%Y %d"}}, "date.format"),
    ({"date": {**MAPPING["date"], "format": "%Y-%m-%d %z "}}, "date.format"),  # #515 review: upload strips the cell  # #492 review: a repeated directive never parses
])
def test_validate_names_the_bad_field(change, field):
    with pytest.raises(ValueError, match=f"^{field}: "):
        validate_profile({**MAPPING, **change})


def test_every_builtin_profile_passes_the_schema():
    for p in load_profiles():
        assert validate_profile(p) is p


@pytest.mark.parametrize("fmt", ["%d/%m/%Y", "%Y-%m-%dT%H:%M:%S%z", "%d %b %Y %Z", "%d.%m.%y"])
def test_a_usable_date_format_passes(fmt):  # #515 review: a time zone directive is valid
    assert validate_profile({**MAPPING, "date": {**MAPPING["date"], "format": fmt}})["date"]["format"] == fmt

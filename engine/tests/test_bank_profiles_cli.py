import json

from engine.bank_profiles_cli import main

CSV = b"Posted,Memo,Value\n03/10/2026,LONDON DIRECT,-47.99\n04/10/2026,CLIENT 1042,600.00\n"
MAPPING = {"id": "test-bank", "match": ["Posted", "Memo", "Value"], "date": {"column": "Posted", "format": "%d/%m/%Y"},
           "amount": {"column": "Value"}, "description": "Memo"}


def run(capsys, *argv):
    code = main([str(a) for a in argv])
    return code, json.loads(capsys.readouterr().out)


def put(firm_dir, *profiles):
    firm_dir.mkdir(exist_ok=True)
    for p in profiles:
        (firm_dir / f"{p['id']}.json").write_text(json.dumps(p), encoding="utf-8")


def test_unknown_layout_then_a_saved_mapping_parses_for_that_firm_only(tmp_path, capsys):
    (tmp_path / "s.csv").write_bytes(CSV)
    firm_a, firm_b = tmp_path / "firm-a", tmp_path / "firm-b"
    code, out = run(capsys, "inspect", "--file", tmp_path / "s.csv", "--firm-dir", firm_a)
    assert code == 0 and out == {"unknown": True, "headers": ["Posted", "Memo", "Value"],
                                 "sample_rows": [["03/10/2026", "LONDON DIRECT", "-47.99"], ["04/10/2026", "CLIENT 1042", "600.00"]]}
    put(firm_a, MAPPING)
    assert run(capsys, "inspect", "--file", tmp_path / "s.csv", "--firm-dir", firm_a) == (0, {"profile": MAPPING, "origin": "firm", "rows": 2})
    assert run(capsys, "inspect", "--file", tmp_path / "s.csv", "--firm-dir", firm_b)[1]["unknown"] is True


def test_a_fit_that_cannot_parse_is_refused(tmp_path, capsys):
    (tmp_path / "s.csv").write_bytes(CSV.replace(b"03/10/2026", b"2026-10-03"))
    put(tmp_path, MAPPING)
    code, out = run(capsys, "inspect", "--file", tmp_path / "s.csv", "--firm-dir", tmp_path, "--name=oct.csv")
    assert code == 2 and out["error"].startswith("oct.csv: line 2 has a date")


def test_saved_mapping_wins_a_tie_but_gives_way_when_it_cannot_parse(tmp_path, capsys):
    """Devin Review on #468: firm first among equals, the next equal fit after a parse failure, skip_rows up to 20."""
    us = {"id": "us-dates", "match": ["Date", "Description", "Amount", "Balance"], "date": {"column": "Date", "format": "%m/%d/%Y"},
          "amount": {"column": "Amount"}, "description": "Description", "balance": "Balance"}
    put(tmp_path, us, {**MAPPING, "id": "deep", "skip_rows": 12})
    files = {"us.csv": b"Date,Description,Amount,Balance\n10/31/2026,CAFE,-4.10,10.00\n",
             "uk.csv": b"Date,Description,Amount,Balance\n31/10/2026,CAFE,-4.10,10.00\n", "deep.csv": b"x\n" * 12 + CSV}
    for name, data in files.items():
        (tmp_path / name).write_bytes(data)
    found = [run(capsys, "inspect", "--file", tmp_path / n, "--firm-dir", tmp_path)[1] for n in files]
    assert [(f["profile"]["id"], f["rows"]) for f in found] == [("us-dates", 1), ("signed-amount", 1), ("deep", 2)]


def test_a_header_matches_only_in_the_profiles_own_encoding(tmp_path, capsys):
    """Devin Review on #468: UTF-8 names match a UTF-8 mapping; a cp1252 mapping doesn't claim a UTF-8 export."""
    accented = {**MAPPING, "match": ["Posted", "Libellé", "Value"], "description": "Libellé"}
    put(tmp_path / "u", {**accented, "id": "utf8"})
    put(tmp_path / "c", {**accented, "id": "cp", "encoding": "cp1252"})
    (tmp_path / "s.csv").write_bytes(CSV.replace(b"Memo", "Libellé".encode()))
    assert run(capsys, "inspect", "--file", tmp_path / "s.csv", "--firm-dir", tmp_path / "u")[1]["profile"]["id"] == "utf8"
    code, out = run(capsys, "inspect", "--file", tmp_path / "s.csv", "--firm-dir", tmp_path / "c")
    assert (code, out["unknown"], out["headers"]) == (0, True, ["Posted", "Libellé", "Value"])

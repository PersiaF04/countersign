import json

from engine.build import build
from engine.forecast import deal_inputs, green_cost_per_kg, history
from engine.paths import sample_client_dir


def test_deal_inputs_read_the_clients_manifest(tmp_path):
    ins = deal_inputs()  # #484: Larkhall's files come from its client.json, pack-relative as sources cite them
    assert ins["client"] == "larkhall" and ins["price"]["source"]["file"].endswith("/sales-invoices/LCR-1240.pdf")
    assert ins["price"]["pence"] == 1950  # read off the invoice, for the item cash_forecast's params name
    assert [f.rsplit("/", 1)[-1] for f in ins["bank"]] == ["2026-09.csv", "2026-10.csv", "2026-11.csv"]
    m = json.loads((sample_client_dir() / "client.json").read_text("utf-8"))
    ev = [{**e, "path": (sample_client_dir().parents[1] / e["path"]).resolve().as_posix()} for e in m["evidence"]][::-1]
    (d := tmp_path / "clients" / "other").mkdir(parents=True)
    (d / "client.json").write_text(json.dumps({**m, "id": "other", "evidence": ev,
                                               "files": {**m["files"], "packaging_price_list": "./x.pdf"}}))
    other = deal_inputs(d)  # another firm's folder: its own paths, absolute; statements in month order
    assert other["client"] == "other" and other["packaging"]["source"]["file"] == (tmp_path / "x.pdf").resolve().as_posix()
    assert [f.rsplit("/", 1)[-1] for f in other["bank"]] == ["2026-09.csv", "2026-10.csv", "2026-11.csv"]


def test_history_opening_and_close():
    h = history()
    assert h["opening"] == 3_007_871
    assert (h["close"]["date"], h["close"]["balance"]) == ("2026-11-30", 2_077_962)
    assert [d["gap"] for d in h["dips"]] == [1_075_942, 1_056_797, 987_888]


def test_green_cost_per_kg_from_bluebell_bills():
    g = green_cost_per_kg()
    assert (g["pence"], g["kg"], g["net"]) == (839, 1670, 1_400_400)


def test_lowest_balance_with_and_without_deal():
    s = build()["series"]
    assert min(s["without_deal"]) == -88_419
    assert s["low_point"] == {"date": "2027-03-11", "pence": -910_481, "series": "with_deal"}

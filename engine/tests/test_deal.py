import json

from engine.paths import PACK
from engine.build import build


def test_deal_known_answers():
    d = build()
    figs = {f["id"]: f for f in d["figures"]}
    assert figs["bank.close_30nov"]["pence"] == 2_077_962
    assert d["alerts"][0]["amount"]["pence"] == 432_400 and d["alerts"][0]["invoice"] == "BCI-5549"
    assert d["offer"]["kg_per_month"] == 1400 and d["offer"]["payment_days"] == 60 and not d["offer"]["needs_person"]
    assert figs["cash.low.with_deal_30"]["pence"] > figs["cash.low.with_deal"]["pence"]


def test_each_scenario_ships_its_daily_series():
    d = build()
    for s in d["scenarios"]:
        assert len(s["series"]) == len(d["series"]["dates"])
        assert min(s["series"]) == s["low_pence"]
        assert d["series"]["dates"][s["series"].index(s["low_pence"])] == s["low_date"]
    offer = next(s for s in d["scenarios"] if s["payment_days"] == 60 and s["roast_loss"] == 0.15)
    assert offer["series"] == d["series"]["with_deal"]


def test_every_source_exists():
    d = build()
    for f in d["figures"]:
        assert f["sources"], f["id"]
        for s in f["sources"]:
            assert (PACK / s["file"]).exists(), s["file"]


def test_build_is_deterministic():
    assert json.dumps(build()) == json.dumps(build())

import json

from engine.bank import PACK
from engine.build import build


def test_deal_known_answers():
    d = build()
    figs = {f["id"]: f for f in d["figures"]}
    assert figs["bank.close_30nov"]["pence"] == 2_077_962
    assert d["alerts"][0]["amount"]["pence"] == 432_400 and d["alerts"][0]["invoice"] == "BCI-5549"
    assert d["offer"]["kg_per_month"] == 1400 and d["offer"]["payment_days"] == 60 and not d["offer"]["needs_person"]
    assert figs["cash.low.with_deal_30"]["pence"] > figs["cash.low.with_deal"]["pence"]


def test_every_source_exists():
    d = build()
    for f in d["figures"]:
        assert f["sources"], f["id"]
        for s in f["sources"]:
            assert (PACK / s["file"]).exists(), s["file"]


def test_build_is_deterministic():
    assert json.dumps(build()) == json.dumps(build())

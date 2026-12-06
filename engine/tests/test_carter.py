import json

from engine.paths import PACK
from engine.clients.carter import OUT, build, flat3_interest


def test_carter_known_answers():
    d = build()
    figs = {f["id"]: f["pence"] for f in d["figures"]}
    t = d["tax"]
    # Rent: 12 x (2,050 + 2,150 + 2,100) = 75,600. Apr-Oct from Rent!C5:E11, Nov from HBL-2026-11-27CR p1.
    assert t["rent"] == 7_560_000
    # Costs to date: Costs!G103 35,715.50 - Mortgage G112 17,640 - architect G96 1,800 = 16,275.50;
    # + Nov statement fees 907.20 - 36.00 credit + WSE-4189 168.00 = 17,314.70.
    # Dec-Mar: 4 x (907.20 + 118 + 210 + 8 + 38.60 + 4 x 24) = 4 x 1,377.80 = 5,511.20. Year 22,825.90.
    assert t["costs"] == 2_282_590
    assert figs["profit.year"] == 5_277_410  # 75,600 - 22,825.90
    assert figs["profit.to_date"] == 3_308_530  # 8 x 6,300 = 50,400 - 17,314.70
    assert figs["sheet.net"] == 1_086_527  # Notes!B5 = 46,580.77 - 35,715.50
    # Finance: Flat 1 12 x 650 = 7,800; Flat 2 12 x 690 = 8,280; Flat 3 interest May 26-Apr 27 = 7,670.41.
    assert flat3_interest() == 767_041 and flat3_interest(9, 11) == 192_113  # printout Sep-Nov total 1,921.13
    assert figs["finance.year"] == 2_375_041
    # Income 36,000 + 52,774.10 = 88,774.10; taxable 76,204.10 -> 37,700 x 20% = 7,540 + 38,504.10 x 40% = 15,401.64
    # = 22,941.64; salary alone (36,000 - 12,570) x 20% = 4,686.00; on property 18,255.64.
    assert t["on_property"] == 1_825_564
    assert t["credit"] == 475_008  # 20% x min(23,750.41, 52,774.10, 76,204.10) = 4,750.08
    assert figs["tax.set_aside"] == 1_350_556  # 18,255.64 - 4,750.08
    assert figs["tax.per_month"] == 112_546  # 13,505.56 / 12 = 1,125.46
    assert figs["capital.architect"] == 180_000 and figs["deposit.flat2"] == 248_077  # PLA-2611; tenancy summary
    assert d["verdict"]["headline"] == "Put aside about £13,500 for 2026-27, about £1,125 a month"
    assert d["alerts"][0]["amount"]["pence"] == 248_077
    assert d["trigger"]["source"]["line"] == 33 and d["cant_tell"] and d["question_for_helen"]["text"]


def test_carter_every_source_exists():
    d = build()
    for f in d["figures"] + [d["alerts"][0]["amount"]]:
        assert f["sources"], f["id"]
        for s in f["sources"]:
            assert (PACK / s["file"]).exists(), s["file"]
            assert any(k in s for k in ("row", "page", "line", "cell")), s


def test_carter_json_is_current():
    assert json.loads(OUT.read_text(encoding="utf-8")) == json.loads(json.dumps(build(), ensure_ascii=False))

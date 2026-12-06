import json

from engine.paths import PACK
from engine.clients.marram_moth import OUT, build, etsy, shopify


def test_marram_moth_known_answers():
    e, s = etsy(), shopify()
    # Etsy Sale rows, Amount column: Sep 4,946.75 + Oct 6,191.55 + Nov 7,489.05 = 18,627.35.
    # Refunds 59.90 + 121.90 + 102.95 = 284.75, so net sales 18,342.60.
    assert (e["sales"], e["refunds"]) == (1_862_735, 28_475)
    # Fees = the three Etsy VAT invoices' "Total Net Seller Fees": 645.70 + 844.45 + 1,107.57 = 2,597.72
    # (the 14 Sep £12.40 duplicate-fee credit, row 212, repays July and is on no invoice).
    assert e["fees"] == 259_772 and e["offsite"] == 34_366  # Offsite Ads 61.48 + 111.63 + 170.55
    assert [x["row"] for x in e["excluded"]] == [212]
    # Shopify charges Sep-Nov = order totals: 12,500.40 + 11,530.50 + 15,913.30 = 39,944.20 (728 charges).
    # Refunds 143.00 + 226.00 + 90.00 plus the 19 Oct £58 chargeback on #MM-1342 (rows 385-386) = 517.00.
    assert (s["sales"], s["refunds"], s["n"]) == (3_994_420, 51_700, 728)
    # Card fees 288.69 + 11.24 (POS) + 285.01 + 390.45 = 975.39, + £10 chargeback fee + 3 x £25 Shopify Basic = 1,060.39.
    assert s["fees"] == 106_039
    d = build()
    figs = {f["id"]: f["pence"] for f in d["figures"]}
    assert figs["etsy.per_100"] == 1_416  # 2,597.72 / 18,342.60 x 100 = 14.162
    assert figs["shopify.per_100"] == 269  # 1,060.39 / 39,427.20 x 100 = 2.689
    assert figs["etsy.sales_net"] == 1_834_260 and figs["etsy.kept"] == 1_574_488  # 18,342.60 - 2,597.72
    assert figs["etsy.extra_cost"] == 210_440  # 2,597.72 - 18,342.60 x 1,060.39 / 39,427.20 (493.32)
    assert d["verdict"]["headline"] == "Keep Etsy: it takes £14.16 of every £100 against £2.69 on Shopify, but it brought in £18,343 of sales"
    assert d["trigger"]["source"]["line"] == 35 and d["cant_tell"] and d["question_for_ellie"]["text"]


def test_marram_moth_every_source_exists():
    for f in build()["figures"]:
        assert f["sources"], f["id"]
        for s in f["sources"]:
            assert (PACK / s["file"]).exists(), s["file"]
            assert any(k in s for k in ("row", "page", "line")), s


def test_marram_moth_json_is_current():
    assert json.loads(OUT.read_text(encoding="utf-8")) == json.loads(json.dumps(build(), ensure_ascii=False))

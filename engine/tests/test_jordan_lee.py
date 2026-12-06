import json

from engine.paths import PACK
from engine.clients.jordan_lee import OUT, build, invoices, uk_rolling


def test_jordan_lee_known_answers():
    d = build()
    figs = {f["id"]: f["pence"] for f in d["figures"]}
    assert figs["poa.paid_2025_26"] == 671_580  # chat lines 2-3: £3,357.90 in January and July 2026
    # Invoices sheet: £144,300 UK invoiced, less £2,150 paid before 6 Apr 2025 (JL-2025-001/002) and £71,000 paid
    # after 5 Apr 2026 (JL-2026-016, 017, 019 = £3,400 plus all April-November 2026 invoices, £67,600) = £71,150.
    # Parallax paid in-year: $2,000 x3 (Nov, Dec, Jan) and $2,900 x2 (Feb, Mar) at HMRC USD rates 1.3328, 1.3126,
    # 1.3329, 1.3410, 1.3573 = £1,500.60 + £1,523.69 + £1,500.49 + £2,162.57 + £2,136.59 = £8,823.94.
    assert figs["income.2025_26"] == 7_115_000 + 882_394
    assert figs["income.2024_25"] == 4_920_000  # PROFILE.md line 17
    # Monthly Totals sheet, Nov 2025 to Oct 2026: 6,300 + 5,900 + 6,600 + 7,000 + 7,300 + 7,500 + 7,800 + 8,100
    # + 8,400 + 7,800 + 9,100 + 9,500 = £91,300. The 12 months to September (Oct 2025's 6,000 in, Oct 2026's 9,500 out) = £87,800.
    assert figs["vat.uk_12m_oct"] == 9_130_000 and uk_rolling(invoices(), "2026-09")[0] == 8_780_000
    assert figs["bank.j_lee_6nov"] == 300_000  # Foundry 6 Nov "FPI J LEE" 3000.00
    assert figs["bank.to_savings"] == 510_000  # FPO J LEE SAVINGS POT: 800 + 900 + 750 + 1,000 + 850 + 800
    assert d["verdict"]["headline"] == "Not yet: plan for well above £3,357.90, his fees rose 63% in 2025-26"
    assert [a["id"] for a in d["alerts"]] == ["vat.threshold", "assistant.contradicts"]
    assert d["cant_tell"] and d["question_for_jordan"]["text"]


def test_jordan_lee_every_source_exists():
    d = build()
    for f in d["figures"]:
        assert f["sources"], f["id"]
        for s in f["sources"]:
            assert (PACK / s["file"]).exists(), s["file"]
            assert any(k in s for k in ("row", "page", "line", "cell")), s


def test_jordan_lee_json_is_current():
    assert json.loads(OUT.read_text(encoding="utf-8")) == json.loads(json.dumps(build(), ensure_ascii=False))

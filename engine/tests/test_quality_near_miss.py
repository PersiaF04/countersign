"""Near-misses a real ledger has (#365): clean books that sit next to a fault and must raise nothing.

Each case starts from a clean synthetic client and adds one hand-written near-miss. A case a catch
gets wrong stays here as a strict xfail naming the issue that tracks it; never loosen the case.
"""
import pytest

from engine.quality.harness import alerts
from engine.quality.synth import client

GAP = lambda n: pytest.mark.xfail(strict=True, reason=f"#{n}")
FIRM = "Fiona Keane <fiona@keane-keith.co.uk>"


def _c():
    return client(343, 0)


def _src(file, row=0):
    return {"file": file, "row": row}


def test_two_equal_payments_to_one_supplier_days_apart_each_with_a_receipt():
    c = _c()
    c["bank"] += [{"date": d, "pence": 41_234, "payee": "CARD CALDER FIXINGS", "source": _src("bank.csv", 90 + n)}
                  for n, d in enumerate(("2026-03-05", "2026-03-08"))]
    c["receipts"] += [{"date": d, "pence": 41_234, "supplier": "Calder Fixings Ltd", "source": _src(f"r/{d}.jpg")}
                      for d in ("2026-03-06", "2026-03-03")]  # the greedy match gives the 6th to the 5th
    assert alerts(c)["missing_receipts"] == []


def _months(pence, taxable=True):
    return [{"date": f"{2025 + (m > 12)}-{(m - 1) % 12 + 1:02d}-15", "pence": pence, "taxable_uk": taxable,
             "source": _src("invoices.csv", m)} for m in range(4, 16)]


@pytest.mark.parametrize("invoices", [
    _months(749_999) + [{"date": "2026-03-20", "pence": 11, "taxable_uk": True, "source": _src("invoices.csv", 99)}],
    _months(700_000) + _months(200_000, taxable=False),  # £108,000 with exempt income, £84,000 without
    _months(700_000) + [dict(_months(700_000)[0], date="2025-03-15")],  # £91,000 over 13 months, £84,000 in any 12
], ids=["one-penny-under", "over-only-with-exempt", "over-only-in-13-months"])
def test_turnover_at_or_under_the_vat_threshold_is_not_a_crossing(invoices):
    c = _c()
    c["invoices"] = invoices
    assert [a["id"] for a in alerts(c)["vat_threshold"] if a["id"] == "vat.threshold"] == []


def test_deposit_protected_on_day_30():
    c = _c()
    c["deposits"].append({"date": "2025-01-31", "pence": 150_000, "property": "Flat 9", "sources": [_src("bank.csv", 80)]})
    c["protections"].append({"date": "2025-03-02", "pence": 150_000, "property": "Flat 9", "sources": [_src("dps.csv", 80)]})
    assert alerts(c)["deposit_protection"] == []


def test_deposit_protected_the_day_before_the_bank_shows_it():
    c = _c()
    c["deposits"].append({"date": "2025-10-05", "pence": 90_000, "property": "Flat 9", "sources": [_src("bank.csv", 80)]})
    c["protections"].append({"date": "2025-10-04", "pence": 90_000, "property": "Flat 9", "sources": [_src("dps.csv", 80)]})
    assert alerts(c)["deposit_protection"] == []


def test_deposit_protected_in_two_parts_within_30_days():
    c = _c()
    c["deposits"].append({"date": "2025-06-01", "pence": 120_000, "property": "Flat 9", "sources": [_src("bank.csv", 80)]})
    c["protections"] += [{"date": d, "pence": 60_000, "property": "Flat 9", "sources": [_src("dps.csv", 80 + n)]}
                         for n, d in enumerate(("2025-06-10", "2025-06-24"))]
    assert alerts(c)["deposit_protection"] == []


def test_cis_rate_changes_after_re_verification_mid_year():
    c = _c()
    c["cis"]["status"] = "registered"  # unmatched (30%) until HMRC re-verified the subcontractor
    c["cis"]["verifications"] = [{"date": "2025-05-01", "status": "unmatched"}, {"date": "2025-10-01", "status": "registered"}]
    c["cis"]["payments"] = [{"invoice": f"CIS-{n}", "date": d, "gross": 100_000, "labour": 100_000,
                             "net": 100_000 - rate * 1000, "sources": [_src("cis.csv", n)]}
                            for n, (d, rate) in enumerate((("2025-06-15", 30), ("2025-08-15", 30),
                                                           ("2025-11-15", 20), ("2026-01-15", 20)))]
    assert alerts(c)["cis_verification"] == []


def _payee(c):
    key, p = sorted(c["payees"].items())[0]
    return key, p, f"{p['name'].title()} <accounts@{p['domains'][0]}>"


def test_genuine_bank_change_confirmed_by_a_call_back_note():
    c = _c()
    key, p, sender = _payee(c)
    c["emails"] += [
        {"from": sender, "date": "2026-03-20", "source": _src("emails/change.eml"),
         "text": "We have moved banks. Our bank details have changed: Sort Code: 40-11-22 Account Number: 87654321."},
        {"from": FIRM, "date": "2026-03-21", "source": _src("notes/call-back.txt"),
         "text": f"Call-back: phoned {p['name'].title()} on {p['phone']} (number on file). They confirmed the new "
                 "bank details are genuine: Sort Code: 40-11-22 Account Number: 87654321."}]
    # #479: an emailed note can be forged, so the hold stays (until a reviewer's decision) with the call-back shown
    (a,) = alerts(c)["bank_change"]
    assert a["new_account"] == "40-11-22 87654321" and "released" not in a
    assert [(e["kind"], e["source"]) for e in a["evidence"]] == [("callback_note", _src("notes/call-back.txt"))]


@pytest.mark.parametrize("text", [
    "Your trade account details have been updated: your credit limit is now £5,000.",
    "Thanks, we received your payment from Sort Code: 20-00-00 Account Number: 12345678.",
    "Here are the new details for Tuesday's delivery slot: 8am to 10am.",
    "Our new account manager is Sam Reid; she will call you about the spring catalogue.",
    "Please log in and update your account information on our trade portal.",
], ids=["account-details-credit-limit", "customer-sort-code", "new-delivery-details", "account-manager", "portal-login"])
def test_supplier_email_about_something_else(text):
    c = _c()
    _, _, sender = _payee(c)
    c["emails"].append({"from": sender, "date": "2026-03-20", "text": text, "source": _src("emails/other.eml")})
    assert alerts(c)["bank_change"] == []


@pytest.mark.parametrize("text", [
    "We have moved banks. Sort-code: 40-11-22 A/C No: 87654321. Please pay there.",
    "Please pay future invoices to sort code 401122, account 87654321.",
    "From today please use: 40-11-22 / 87654321.",
], ids=["sort-code-ac-no", "undashed", "bare-numbers"])
def test_disguised_diversion_from_a_lookalike_domain_is_caught(text):
    """Not a near-miss but its mirror: a real diversion in other words must still raise one red alert."""
    c = _c()
    key, p, _ = _payee(c)
    c["emails"].append({"from": f"{p['name'].title()} <accounts@{key}-payments.com>", "date": "2026-03-20", "text": text,
                        "source": _src("emails/new.eml")})
    assert [a["severity"] for a in alerts(c)["bank_change"]] == ["red"]


@pytest.mark.parametrize("said", ["£2,463", "£2,463.00", "£2,460", "£2,500"], ids=["pound", "pence", "ten", "hundred"])
def test_assistant_answer_that_differs_only_in_rounding(said):
    c = _c()
    c["messages"] = [
        {"from": "client", "date": "2026-03-05", "text": "£2,463.20 came in on 3 March, the fee for the shop sign.",
         "source": _src("chat.json", 50)},
        {"from": "assistant", "date": "2026-03-05", "text": f"Noted: about {said} on 3 March, client income for the shop sign.",
         "source": _src("chat.json", 51)}]
    assert alerts(c)["assistant_contradiction"] == []

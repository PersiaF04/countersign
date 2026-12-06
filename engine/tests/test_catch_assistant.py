from email import message_from_bytes, policy

from engine.paths import PACK
from engine.catches.assistant_contradiction import assistant_contradictions
from engine.clients.jordan_lee import ASSISTANT, BANK_NOV, VOICE, bank_line, line_of


def jordan_messages():
    mail = message_from_bytes((PACK / ASSISTANT).read_bytes(), policy=policy.default)
    return [{"from": "assistant", "date": "2026-12-01", "text": mail.get_body(("plain",)).get_content(),
             "source": line_of(ASSISTANT, "record it as income")},
            {"from": "client", "date": "2026-12-03", "text": (PACK / VOICE).read_text(encoding="utf-8"),
             "source": line_of(VOICE, "own savings")}]


def test_jordan_assistant_contradicts_his_voice_note_known_answer():
    lee = bank_line(BANK_NOV, "FPI J LEE")
    ledger = [{"date": "2026-10-06", "pence": 300_000, "payee": "J LEE", "source": {"file": "decoy", "line": 1}},
              {"date": "2026-11-06", "pence": 300_000, "payee": "J LEE", "source": lee}]
    [a] = assistant_contradictions(jordan_messages(), ledger, name="Jordan")
    assert a["id"] == "assistant.contradicts:2026-11-06:300000" and a["kind"] == "assistant.contradicts" and a["severity"] == "amber" and a["rule"]["name"].startswith("HMRC BIM31015")
    assert a["pence"] == 300_000 and a["date"] == "2026-11-06"
    assert "6 Nov is client income" in a["detail"] and "their own money" in a["detail"]
    assert a["sources"] == [line_of(ASSISTANT, "record it as income"), line_of(VOICE, "own savings"), lee]
    assert "Ask Jordan directly" in a["action"]


def msg(who, text, day="2026-12-01"):
    return {"from": who, "date": day, "text": text, "source": {"file": f"{who}.txt", "line": 1}}


def test_agreement_is_no_alert():
    ms = [msg("assistant", "£1,200.00 on 3 November is a fee for the logo job."),
          msg("client", "Yes the 1,200.00 on the 3rd of November was an invoice I sent.")]
    assert assistant_contradictions(ms, []) == []


def test_amounts_five_pounds_apart_do_not_pair():
    ms = [msg("assistant", "£500.00 on 2 November is client income."),
          msg("client", "The £505.00 on 2 November was a gift from my mum.")]
    [a] = assistant_contradictions(ms, [])
    assert a["title"].startswith("Only the client's assistant says the £500.00")
    assert a["sources"] == [ms[0]["source"]]


def test_assistant_only_claim_is_amber_confirm_with_bank_line():
    ms = [msg("assistant", "£750.00 received on 20 November is a payment for a rush edit."),
          msg("client", "Thanks, speak soon.")]
    bank = {"date": "2026-11-21", "pence": 75_050, "payee": "ACME", "source": {"file": "b.json", "line": 9}}
    [a] = assistant_contradictions(ms, [bank], name="Sam")
    assert a["severity"] == "amber" and "confirm with the client" in a["detail"]
    assert a["sources"] == [ms[0]["source"], bank["source"]]


def test_rounded_amounts_agree_but_still_catch_a_contradiction():
    """#376: "about £2,500" or "£2,460" is the client's £2,463.20 rounded; a different kind is still a contradiction."""
    fee = msg("client", "£2,463.20 came in on 3 November, the fee for the shop sign.")
    for said in ("about £2,460", "about £2,500"):
        assert assistant_contradictions([fee, msg("assistant", f"{said} on 3 November is client income.")], []) == []
    own = msg("client", "The £2,463.20 on 3 November was my own savings.")
    [a] = assistant_contradictions([own, msg("assistant", "About £2,500 on 3 November is client income.")], [])
    assert "own money" in a["title"] and len(a["sources"]) == 2
    for said in ("£2,600", "£2,470.50"):  # past half the rounding step, or written to the penny
        [a] = assistant_contradictions([fee, msg("assistant", f"{said} on 3 November is client income.")], [])
        assert a["title"].startswith("Only")


def test_an_exact_client_claim_beats_a_rounding_match():
    """Review of #410: the client's own £2,500 savings is the sum meant, not a £2,480 fee twelve days later."""
    ms = [msg("assistant", "£2,500 on 3 November is client income."),
          msg("client", "The £2,500 on 3 November was my own savings.\n\nAnd £2,480.00 came in on 15 November, a fee.")]
    [a] = assistant_contradictions(ms, [])
    assert "own money" in a["title"]
    ms[1] = msg("client", "£2,480.00 came in on 15 November, the fee for the sign.")
    [a] = assistant_contradictions(ms, [])
    assert a["title"].startswith("Only")  # 12 days apart: not the same sum rounded
    ms[1] = msg("client", "Yes, the £2,480.00 was a fee.", day="2026-12-01")  # a late reply naming no date agrees
    assert assistant_contradictions(ms, []) == []

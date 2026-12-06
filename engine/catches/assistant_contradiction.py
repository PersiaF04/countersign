"""Check what a client's AI assistant says against the client's own word and the bank (#216).

Messages are {"from": "client"|"assistant"|"firm", "date": "YYYY-MM-DD", "text", "source"}; ledger
lines are {"date", "pence", "payee", "source"}. A claim is an amount (£, plain with pence, or "three
grand") in a paragraph that uses income words or personal-money words, dated by a date in the same
paragraph or else the message date. Rules only, no model: the follow-up always goes to the client.

An assistant may round (#376): a whole-pound amount that is a multiple of £100 or £10 agrees with a client
amount within half that step ("about £2,500" for £2,463.20); otherwise amounts agree within £1.
"""
import re
from datetime import date

RULE = {"name": "HMRC BIM31015: business receipts",
        "url": "https://www.gov.uk/hmrc-internal-manuals/business-income-manual/bim31015"}
INCOME = ("income", "client job", "invoice", "fee", "payment for")
PERSONAL = ("savings", "own money", "transfer from my", "loan", "gift", "refund")
TOLERANCE, WINDOW = 100, 7  # pence; days between a claim and its bank line
WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"]
MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september",
          "october", "november", "december"]
_ORD = ("first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth "
        "fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth").split()
ORDINALS = {w: i for i, w in enumerate(_ORD + [f"twenty-{w}" for w in _ORD[:9]] + ["thirtieth", "thirty-first"], 1)}
NUM = r"\d{1,3}(?:,\d{3})+|\d+"
AMOUNT = re.compile(rf"£\s?({NUM})(?:\.(\d\d))?|\b({NUM})\.(\d\d)\b|\b({'|'.join(WORDS)})\s+(?:grand|thousand)\b", re.I)
DAY = re.compile(rf"\b(\d{{1,2}})(?:st|nd|rd|th)?\s+(?:of\s+)?({'|'.join(MONTHS)})\b|"
                 rf"\b({'|'.join(ORDINALS)})\s+of\s+({'|'.join(MONTHS)})\b", re.I)


def _pence(m: re.Match) -> int:
    if m[5]:
        return (WORDS.index(m[5].lower()) + 1) * 100_000
    whole, pence = (m[1], m[2]) if m[1] else (m[3], m[4])
    return int(whole.replace(",", "")) * 100 + int(pence or 0)


def _slack(m: re.Match, pence: int) -> int:
    """How far a client amount may be from this one and still be the same sum, given how it was written."""
    if m[2] or m[4]:  # written to the penny
        return TOLERANCE
    step = next((s for s in (10_000, 1_000) if pence % s == 0), 0)
    return max(TOLERANCE, step // 2)


def _day(text: str, sent: str) -> str:
    m = DAY.search(text)
    if not m:
        return sent
    d = int(m[1]) if m[1] else ORDINALS[m[3].lower()]
    mon = MONTHS.index((m[2] or m[4]).lower()) + 1
    y = int(sent[:4]) - (date(int(sent[:4]), mon, d).isoformat() > sent)  # latest such date on or before sending
    return date(y, mon, d).isoformat()


def claims(msg: dict) -> list[dict]:
    out = []
    for para in re.split(r"\n\s*\n|\n(?=\d+\.\s)", msg["text"]):
        low = para.lower()
        inc, own = any(w in low for w in INCOME), any(w in low for w in PERSONAL)
        kind = "income" if inc and not own else "personal" if own and not inc else None
        out += [{"pence": _pence(m), "slack": _slack(m, _pence(m)), "date": _day(para, msg["date"]), "kind": kind,
                 "dated": bool(DAY.search(para)), "msg": msg} for m in AMOUNT.finditer(para)]
    return out


def _gbp(p: int) -> str:
    return f"£{p / 100:,.2f}"


def _days(a: str, b: str) -> int:
    return abs((date.fromisoformat(a) - date.fromisoformat(b)).days)


def assistant_contradictions(messages: list[dict], ledger: list[dict], *, name: str = "the client") -> list[dict]:
    said = [c for m in messages if m["from"] == "assistant" for c in claims(m) if c["kind"]]
    own = [c for m in messages if m["from"] == "client" for c in claims(m) if c["kind"]]
    label = {"income": "client income", "personal": "their own money"}
    alerts = []
    for a in said:
        # a client claim of the same sum wins; only without one is a rounded amount read against claims that do
        # not name a date more than a week from its own (a reply's send date alone rules nothing out)
        near = lambda c: not (c["dated"] and a["dated"]) or _days(c["date"], a["date"]) <= WINDOW
        same = [c for c in own if abs(c["pence"] - a["pence"]) <= TOLERANCE] or \
               [c for c in own if abs(c["pence"] - a["pence"]) <= a["slack"] and near(c)]
        if any(c["kind"] == a["kind"] for c in same):
            continue
        other = next((c for c in same if c["kind"] != a["kind"]), None)
        bank = next((t for t in ledger if abs(abs(t["pence"]) - a["pence"]) <= TOLERANCE
                     and _days(t["date"], a["date"]) <= WINDOW), None)
        d = date.fromisoformat(a["date"])
        amount, on = _gbp(a["pence"]), f"{d.day} {d:%b}"
        if other:
            title = f"{name}'s assistant called {label[other['kind']]} {label[a['kind']]}"
            detail = f"The assistant says the {amount} of {on} is {label[a['kind']]}; {name}'s own message says it is {label[other['kind']]}."
        else:
            title = f"Only {name}'s assistant says the {amount} of {on} is {label[a['kind']]}"
            detail = f"{name} has not said what the {amount} of {on} is; confirm with the client before using it."
        alerts.append({"id": f"assistant.contradicts:{a['date']}:{a['pence']}", "kind": "assistant.contradicts", "severity": "amber", "title": title, "detail": detail,
                       "pence": a["pence"], "date": a["date"],
                       "action": f"Ask {name} directly, not the assistant, and leave it out of the figures until they answer",
                       "rule": RULE, "sources": [a["msg"]["source"]] + ([other["msg"]["source"]] if other else [])
                       + ([bank["source"]] if bank else [])})
    return alerts

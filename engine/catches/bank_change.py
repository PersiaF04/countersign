"""Bank-details change (payment diversion, #213). Messages: {"from", "date", "text", "source"} in order received.
known_payees: key -> {"name", "domains", "accounts" ("12-34-56 12345678" or IBAN), "phone", "invoices": {id: {"pence",
"due", "sources"}}}. Red: new details from an unusual domain or first-time sender; amber: wording only or usual sender.
A forwarded copy (#389) is judged as its original sender's (the From in the quoted header), and when a direct copy asks
for the same new details it adds its source to that catch instead of raising another.
A call-back note in a message never clears or downgrades a catch (#479): From headers are not authenticated, so it is
only shown on the catch as `evidence`. Only a signed-in reviewer's `bank_change.released` decision releases a hold
(mark_released)."""
import re
from email.utils import parseaddr

from engine.firm import load_firm

FORWARDED = re.compile(r"-{5,} ?Forwarded message ?-{5,}.*?^\s*From:\s*(.+?)\s*$", re.S | re.I | re.M)

WORDING = re.compile(r"\b(new|chang\w*|updat\w*|amended|switch\w*)\b[^.]{0,40}?\b(bank|banking|account|payment)\s+"
                     r"(details|account|information)|\b(bank|banking|account|payment)\s+details\s+(have|has)\s+"
                     r"(now\s+)?(changed|been\s+updated|updated|moved)|\b(moved|switched|changed)\s+banks?\b", re.I)
NEGATION = re.compile(r"\b(no|not|never|unchanged)\b|n't", re.I)
SORT = re.compile(r"\bsort[\s-]*code\b[\s:.-]*(\d\d)[-\s/]?(\d\d)[-\s/]?(\d\d)\b", re.I)  # 40-11-22, 401122, 40 11 22
ACCOUNT = re.compile(r"\b(?:account|acct|acc|a/c)\.?(?:\s*(?:number|num|no)\.?|\s*#)?[\s:.-]*(\d{8})\b", re.I)
BARE = re.compile(r"\b(\d\d)[- \t](\d\d)[- \t](\d\d)(?:[ \t]*[/,;:][ \t]*|[ \t]+)(\d{8})\b")  # "40-11-22 / 87654321", "40 11 22 87654321"
# A date a bare pair may not start inside (#487): 2026-11-30, or day-month-year with one separator (30-11-26, 30 11 26)
DATE = re.compile(r"\b(?:\d{4}-\d\d-\d\d|(\d\d?)([-/. ])(\d\d?)\2\d\d(?:\d\d)?)\b")


def _in_date(text: str, at: int) -> bool:
    """`at` falls inside a date, so a bare pair starting there is the date's tail and the fields after it; or inside
    a longer run of numbers with the pair's own separator (a pasted row: 12<tab>34<tab>56<tab>78<tab>12345678)."""
    if at >= 2 and text[at - 2].isdigit() and text[at - 1] == text[at + 2]:
        return True
    return any(d.start() < at < d.end() and (not d[1] or (1 <= int(d[1]) <= 31 and 1 <= int(d[3]) <= 12))
               for d in DATE.finditer(text))
# Not bare details: a date ("delivered 20-03-26 12345678", "Date:\n20-03-26 12345678").
NOT_BARE = re.compile(r"\b(?:date|dated|delivered|shipped|due|order|ref)(?:\s*:\s*|[^\w\n]{0,3})\Z", re.I)
QUOTED = re.compile(r"^[ \t]*>.*$", re.M)  # a line quoted from earlier mail: history, not this message's request
YOURS = re.compile(r"\byour\s+(?:\w+\s+)?$", re.I)  # "your trade account details": the customer's account
# "we received your payment from <details>": the customer's own account (a refund "from" ours is still ours)
THEIRS = re.compile(r"\b(?:your|(?:we|I)(?:\s+have|'ve)?\s+received)\s+(?:your\s+)?(?:payment|transfer|remittance)s?\b[^.\n]{0,25}\bfrom\s*:?\s*$"
                    r"|\bfrom\s+your\s+(?:own\s+)?(?:bank\s+)?(?:account)?\s*:?\s*$", re.I)
IBAN = re.compile(r"\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?\b", re.I)  # candidates; see iban()
IBAN_START = re.compile(r"\b[A-Z]{2}\d{2}", re.I)
IBAN_LEN = dict((c[:2], int(c[2:])) for c in (  # per-country length, SWIFT IBAN registry
    "AD24 AE23 AL28 AT20 AZ28 BA20 BE16 BG22 BH22 BR29 BY28 CH21 CR22 CY28 CZ24 DE22 DK18 DO28 EE20 EG29 ES24 FI18 "
    "FO18 FR27 GB22 GE22 GI23 GL18 GR27 GT28 HR21 HU28 IE22 IL23 IQ23 IS26 IT27 JO30 KW30 KZ20 LB28 LC32 LI21 LT20 "
    "LU20 LV21 MC27 MD24 ME22 MK19 MR27 MT31 MU30 NL18 NO15 PK24 PL28 PS29 PT25 QA29 RO24 RS22 SA24 SC31 SE24 SI19 "
    "SK24 SM27 ST25 SV28 TL23 TN24 TR26 UA29 VA22 VG24 XK20").split())
CALL_BACK = re.compile(r"\b(?:call[\s-]?back|phoned|rang|called|spoke\s+to)\b[^\n]*?\bconfirm(?:s|ed)?\b", re.I)
POSITIVE = re.compile(r"\b(?:genuine|correct|legitimate|authentic|valid)\b", re.I)  # confirmed *as* theirs
DOUBT = re.compile(r"\b(?:fraud\w*|scam\w*|fake|spoof\w*|suspicious)\b", re.I)
RULE = {"name": "Verify by phoning a number already on file, never one in the email (NCSC: payment diversion)",
        "url": "https://www.ncsc.gov.uk/guidance/business-email-compromise"}


def iban(candidate: str) -> str | None:
    """The country's IBAN length, if it passes mod-97, so a trailing "EUR" is not read as the last group."""
    s = re.sub(r"\s", "", candidate).upper()  # "de89 3704 ..." as written in an email
    if not re.fullmatch(r"[A-Z0-9]+", s):  # a lookalike such as "İ" is not an IBAN character
        return None
    n = IBAN_LEN.get(s[:2], 99)
    ok = len(s) >= n and int("".join(str(int(c, 36)) for c in s[4:n] + s[:4])) % 97 == 1
    return s[:n] if ok else None


def normal_iban(raw: str | None) -> str | None:
    """A whole field holding one IBAN, spaces stripped and uppercased, if it passes mod-97; else None (#429)."""
    s = re.sub(r"\s", "", raw or "").upper()
    layout = r"GB\d{2}[A-Z]{4}\d{14}" if s[:2] == "GB" else r"[A-Z]{2}\d{2}[A-Z0-9]{11,30}"  # GB: bank, sort code, account
    return s if re.fullmatch(layout, s) and iban(s) == s else None


def account_key(a: str | None) -> str | None:
    """One form to compare bank details by (#429): "12-34-56 12345678" for UK details and for the sort code and
    account a GB IBAN embeds (GBkk BANK SSSSSS AAAAAAAA); any other IBAN itself. None when it reads as neither."""
    if m := re.fullmatch(r"\s*(\d\d)[-\s]?(\d\d)[-\s]?(\d\d)\s+(\d{8})\s*", a or ""):
        return f"{m[1]}-{m[2]}-{m[3]} {m[4]}"
    if not (s := normal_iban(a)):
        return None
    return f"{s[8:10]}-{s[10:12]}-{s[12:14]} {s[14:22]}" if s[:2] == "GB" else s


def same_account(a: str, known) -> bool:
    """`a` names the same account as one of `known`, whichever form (UK details, IBAN) each is written in."""
    return (k := account_key(a)) is not None and k in {account_key(x) for x in known}


def _accounts(text: str) -> list[tuple[str, list[tuple[int, int]]]]:
    """(account, spans of its fields in text): a labelled sort code + account pair, each bare pair, then each IBAN."""
    acs, pair = list(ACCOUNT.finditer(text)), []  # labelled ("Sort-code", "A/C No"): each sort code with the account
    gap = lambda sc, a: max(a.start() - sc.end(), sc.start() - a.end(), 0)  # number nearest it, either side
    for sc in SORT.finditer(text):
        if ac := min(acs, key=lambda a: gap(sc, a), default=None):
            if (a := f"{'-'.join(sc.group(1, 2, 3))} {ac.group(1)}") not in [x for x, _ in pair]:
                pair.append((a, [sc.span(), ac.span()]))
    for m in BARE.finditer(text):  # a dashed or spaced sort code with the account number right after it, even beside a quote
        if NOT_BARE.search(text[max(0, m.start() - 200):m.start()]) or _in_date(text, m.start()):
            continue
        if (a := f"{'-'.join(m.group(1, 2, 3))} {m.group(4)}") not in [x for x, _ in pair]:
            pair.append((a, [m.span()]))
    found, end = list(pair), 0
    for start in (s.start() for s in IBAN_START.finditer(text)):  # every start: a long candidate may run into the next
        if start >= end and (m := IBAN.match(text, start)) and (i := iban(m.group(0))):
            end = start + len(re.match(r"(?:\s*\S){%d}" % len(i), m.group(0)).group(0))
            found.append((i, [(start, end)]))
    return [(a, at) for a, at in found if not THEIRS.search(text[max(0, at[0][0] - 60):at[0][0]])]


def accounts_in(text: str) -> list[str]:
    return [a for a, _ in _accounts(text)]


def _named(invoice: str, text: str):
    """Where `text` names the invoice as a whole token (#513): bill 123 is not named by "1234" or "INV-123", nor bill
    INV-12 by "INV-12-A" (a hyphen joins a longer reference on either side)."""
    return re.finditer(r"(?<![\w-])" + re.escape(invoice) + r"(?!\w|-\w)", text)


def _names(invoice: str, text: str) -> bool:
    return next(_named(invoice, text), None) is not None


def _nearest(text: str, refs: list[str], at: list[tuple[int, int]], invoices: dict) -> str | None:
    """The invoice cited closest to a field of the new details (spans `at`); ties go to the latest due."""
    gap = lambda i: min(max(a - m.end(), m.start() - b, 0) for m in _named(i, text) for a, b in at)
    return min(sorted(refs, key=lambda i: invoices[i].get("due") or "", reverse=True), key=gap, default=None)


def asks_change(text: str) -> bool:
    """Change wording, unless negated just before it ("our bank details have not changed") or about the reader's own
    account ("your trade account details have been updated")."""
    noun = lambda m: m.start(2) if (m.group(2) or "").lower() == "account" else m.start(4) if (  # "your payment
        m.group(4) or "").lower() == "account" else None  # details" may still mean where to pay us: keep it
    return any(not NEGATION.search(text[max(0, m.start() - 25):m.start()] + m.group(0))
               and (noun(m) is None or not YOURS.search(text[max(0, noun(m) - 30):noun(m)]))
               for m in WORDING.finditer(text))


def _payee(msg: dict, sender: str, known_payees: dict):
    """Who a message claims to be (#513): the one payee whose domain it is from; then the payee with the longest name in
    the sender's name or domain, so "Oak Packaging Services" is never taken for Oak Packaging; then one whose bill it
    names (invoice numbers repeat across suppliers, and a billing service's domain can sit on several bills); then
    any payee on that domain."""
    name, domain = parseaddr(msg["from"])[0].casefold(), sender.split("@")[-1]
    named = lambda p: (re.search(r"(?<!\w)" + re.escape(p["name"].casefold()) + r"(?!\w)", name)  # noqa: E731
                       or p["name"].casefold().replace(" ", "") in domain)
    on_domain = [kp for kp in known_payees.items() if domain in kp[1]["domains"]]
    sole = on_domain if len(on_domain) == 1 else []
    invoiced = [kp for kp in known_payees.items() if any(_names(i, msg["text"]) for i in kp[1]["invoices"])]
    by_name = sorted((kp for kp in known_payees.items() if named(kp[1])), key=lambda kp: -len(kp[1]["name"]))
    ranked = sole + by_name + invoiced + on_domain
    return ranked[0] if ranked else (None, None)


def _reviewers() -> set[str]:
    try:
        return {p.name.casefold() for p in load_firm().reviewers}
    except (OSError, ValueError, KeyError):
        return set()


def _call_back(msg: dict, text: str, sender: str, known_payees: dict, reviewers: set[str]):
    """A call-back note (#373): a firm reviewer (by name, from a domain that is not the payee's or a lookalike) phoned
    the payee on the number on file, who confirmed the details as genuine. (payee key, details confirmed, what it says)
    or None. The name is only a From header anyone can forge, so a note is evidence, never a release (#479)."""
    digits, domain, said = re.sub(r"(?<=\d)[\s-](?=\d)", "", text), sender.split("@")[-1], CALL_BACK.search(text)
    clause = said and said.group(0) + re.split(r"\.(?:\s|$)", text[said.end():], maxsplit=1)[0]
    if (not said or not POSITIVE.search(clause) or NEGATION.search(clause) or DOUBT.search(clause)
            or parseaddr(msg["from"])[0].strip().casefold() not in reviewers):
        return None
    for key, p in known_payees.items():
        phone = re.sub(r"\D", "", p.get("phone") or "")
        first = (p["name"].split() or [""])[0].casefold()  # a lookalike of any payee sharing the first word (#513)
        if phone and phone in digits and domain not in p["domains"] and first not in domain:
            return key, set(accounts_in(text)), clause.strip()
    return None


def bank_change(messages: list[dict], known_payees: dict, own: list[str] = ()) -> list[dict]:
    """`own`: the client's own bank accounts (#470). Details in a message that are the client's own ("Thanks, received
    payment from <them>") are where the money came from, not where to pay: they are dropped, whatever the wording."""
    alerts, seen, forwards, notes, reviewers = [], set(), set(), [], _reviewers()
    for msg in messages:
        fwd = FORWARDED.search(msg["text"])
        quoted = msg["text"][fwd.end():] if fwd else ""
        # the client's own account in a quoted receipt is no request: the cover note is then judged (#470)
        fwd = fwd if fwd and parseaddr(fwd.group(1))[1] and (asks_change(quoted) or any(
            not same_account(a, own) for a in accounts_in(quoted))) else None
        cover = msg["text"][:fwd.start()] if fwd else ""
        if fwd:  # the quoted email makes the request: judge it and its sender, not the client's cover note
            msg = {**msg, "from": fwd.group(1), "text": quoted}
        sender = parseaddr(msg["from"])[1].lower()
        blank = QUOTED.sub(lambda m: " " * len(m.group(0)), msg["text"])  # same offsets: quoted bills still count
        first, text = sender not in seen, blank if blank.strip() else msg["text"]  # judge the new part only
        if not fwd:  # a forwarded copy is not a further email from that sender
            seen.add(sender)
        if note := _call_back(msg, text, sender, known_payees, reviewers):  # judged after every message, in any order
            notes.append([sender, None, *note, msg["source"]])  # [1]: the catch its own details raise, if any
        key, p = (note[0], known_payees[note[0]]) if note else _payee(msg, sender, known_payees)  # the payee it phoned
        spots, wording = [(a, x) for a, x in _accounts(text) if not same_account(a, own)], asks_change(text)
        found = [a for a, _ in spots]
        new = [a for a in found if not p or not same_account(a, p["accounts"])]
        if not (wording or (p and new)) or (found and not new):
            continue
        who = p["name"].title() if p else "the sender"
        unusual = p and (sender.split("@")[-1] not in p["domains"] or first)
        w = WORDING.search(text)
        at = next((x for a, x in spots if a in new), [w.span() if w else (0, 0)])
        refs = [i for i in (p or {}).get("invoices", {}) if _names(i, msg["text"])]  # a reply may cite other bills too
        inv = _nearest(msg["text"], refs, at, (p or {}).get("invoices", {}))
        if fwd and not inv:  # the quote names no bill: one the client's note names is held (an extra hold is safe)
            inv = max((i for i in (p or {}).get("invoices", {}) if _names(i, cover)),
                      key=lambda i: p["invoices"][i].get("due") or "", default=None)
        bill = p["invoices"][inv] if inv else {}
        held = f" Hold {inv} (£{bill['pence'] / 100:,.2f}) until then." if inv else ""
        alerts.append({
            "id": f"bank_change.{key or sender}", "kind": "bank_change", "severity": "red" if new and unusual else "amber",
            "title": f"{who.capitalize()} asks to be paid to {'new bank details' if new else 'changed bank details'}",
            "detail": (f"{sender} {'is not a usual address for ' + who if unusual else 'writes'}; new details: "
                       f"{', '.join(new) or 'none given'}; on record: {', '.join((p or {}).get('accounts', [])) or 'none'}."
                       f" Phone {who} on a number already on file, never one in the email.{held}"),
            "action": f"Phone {who} on a number already on file", "pence": bill.get("pence"),
            "deadline": bill.get("due"), "rule": RULE, "sources": [msg["source"]] + bill.get("sources", []),
            "supplier": key, "invoice": inv, "sender": sender, "new_account": new[0] if new else None,
            "known_phone": (p or {}).get("phone"),
            # who asks, and the email that names the bill (#431): a forward's note may name it when the ask doesn't
            "sender_source": msg["source"], "invoice_source": msg["source"] if inv else None,
        })
        if fwd:
            forwards.add(len(alerts) - 1)
        if note:
            notes[-1][1] = len(alerts) - 1
    by_note = {n for _, n, *_ in notes if n is not None}
    askers = {a["sender"] for i, a in enumerate(alerts) if i not in by_note}  # a note from the asker verifies nothing
    keep = _fold_notes(alerts, by_note)
    for who, n, key, accs, says, source in notes:
        for i in keep:
            if who not in askers and i != n and alerts[i]["supplier"] == key and alerts[i]["new_account"] in accs:
                alerts[i].setdefault("evidence", []).append({"kind": "callback_note", "source": source, "says": says})
    return _fold_forwards([alerts[i] for i in keep], {n for n, i in enumerate(keep) if i in forwards})


def _fold_notes(alerts: list[dict], by_note: set[int]) -> list[int]:
    """Indices kept, requests first: a note's own catch folds into a request for the same payee and details whose
    invoice doesn't conflict (lending it the note's invoice if it had none); otherwise it stays as a hold of its own
    (it may be the diversion), after the requests, so a later (id, invoice) dedupe keeps the request."""
    direct = [i for i in range(len(alerts)) if i not in by_note]
    keep = list(direct)
    for n in sorted(by_note):
        f = alerts[n]
        d = min((alerts[i] for i in direct if (alerts[i]["supplier"], alerts[i]["new_account"]) == (f["supplier"], f[
            "new_account"]) and (None in (alerts[i]["invoice"], f["invoice"]) or alerts[i]["invoice"] == f["invoice"])),
                key=lambda d: d["invoice"] != f["invoice"], default=None)  # same invoice first
        if d is None:
            keep.append(n)
        elif f["invoice"] and not d["invoice"]:
            d.update(invoice=f["invoice"], pence=f["pence"], deadline=f["deadline"], invoice_source=f["invoice_source"],
                     detail=d["detail"] + f["detail"][f["detail"].index(" Hold "):])
            d["sources"] += f["sources"][1:]  # the bill's sources; the note itself shows as evidence
    return keep


def mark_released(alerts: list[dict], decisions: list[dict]) -> list[dict]:
    """Mark (never drop) each catch a signed-in reviewer's `bank_change.released` decision names (#479) by its id,
    invoice and new details, so a reused id (another bill, other details) is not released: `released` is {by, at,
    phone_called, note} from the latest match. Pass only the client's own decisions; other kinds are ignored."""
    key = lambda x: (x.get("catch_id", x.get("id")), x.get("invoice"), x.get("new_account"))
    rel = {key(d): d for d in sorted((d for d in decisions if d.get("kind") == "bank_change.released"),
                                     key=lambda d: d.get("at") or "")}
    return [{**a, "released": {k: rel[key(a)].get(k) for k in ("by", "at", "phone_called", "note")}}
            if key(a) in rel else a for a in alerts]


def _fold_forwards(alerts: list[dict], forwards: set[int]) -> list[dict]:
    """A forwarded copy whose sender, payee and new details match a direct message's catch, and whose invoice doesn't
    conflict, becomes a source of that catch (lending it its invoice if it had none). Direct catches come first, so a
    later (id, invoice) dedupe keeps the direct email's assessment over a forward's."""
    same = lambda d, f: ((d["sender"], d["supplier"], d["new_account"]) == (f["sender"], f["supplier"], f["new_account"])
                         and (None in (d["invoice"], f["invoice"]) or d["invoice"] == f["invoice"]))
    direct, kept = [a for i, a in enumerate(alerts) if i not in forwards], []
    for f in (alerts[i] for i in sorted(forwards)):
        d = min((d for d in direct if same(d, f)), key=lambda d: d["invoice"] != f["invoice"], default=None)  # exact first
        if d is None:
            kept.append(f)
        elif f["invoice"] and not d["invoice"]:  # only the client's note named the bill: hold it on the one catch
            d.update(invoice=f["invoice"], pence=f["pence"], deadline=f["deadline"], invoice_source=f["invoice_source"],
                     detail=d["detail"] + f["detail"][f["detail"].index(" Hold "):])
            d["sources"] += f["sources"]  # the supplier's own email stays first, and stays its sender_source
        else:
            d["sources"].append(f["sources"][0])
    return direct + kept

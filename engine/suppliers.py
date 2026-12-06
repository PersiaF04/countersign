"""Supplier bills (PDF + UBL counted once), payee fingerprints and price-list checks."""
import base64
import quopri
import re
import zlib
from datetime import date

from engine.catches.bank_change import bank_change
from engine.payees import payee_key, payee_keys
from engine.paths import PACK, client_paths
from engine.sources import money_pence, read_eml, read_ubl

MONTHS = {m: i for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july", "august",
                                      "september", "october", "november", "december"], start=1)}


def _gbp(p: int) -> str:
    return ("-" if p < 0 else "") + f"£{abs(p) / 100:,.2f}"


def figure(id_, label, pence, sources, how) -> dict:
    return {"id": id_, "label": label, "pence": int(pence), "display": _gbp(int(pence)), "sources": sources, "how": how}


def _streams(raw: bytes):
    for m in re.finditer(rb"<<((?:(?!>>\s*stream).)*?/Length (\d+).*?)>>\s*stream\r?\n", raw, re.S):
        data = raw[m.end():m.end() + int(m.group(2))]
        for f in re.findall(rb"/(ASCII85Decode|FlateDecode)", m.group(1)):
            data = base64.a85decode(data.replace(b"~>", b"").strip()) if f == b"ASCII85Decode" else zlib.decompress(data)
        yield data


def _unescape(s: str) -> str:
    return re.sub(r"\\([0-7]{1,3}|.)", lambda m: chr(int(m.group(1), 8)) if m.group(1).isdigit()
                  else {"n": "\n", "t": "\t"}.get(m.group(1), m.group(1)), s)


def pdf_lines(rel: str) -> list[dict]:
    """Text shown by each Tj, in order, decoded through the ToUnicode CMaps. Line numbers are per page."""
    streams = list(_streams((PACK / rel).read_bytes()))
    cmap = {}
    for s in streams:
        if b"begincmap" in s:
            for src, dst in re.findall(rb"<([0-9A-Fa-f]{2})>\s*<([0-9A-Fa-f]{4})>", s):
                if int(dst, 16):
                    cmap[chr(int(src, 16))] = chr(int(dst, 16))
    out, page = [], 0
    for s in streams:
        if b"BT" not in s or b"begincmap" in s:
            continue
        page += 1
        for n, t in enumerate(re.findall(r"\(((?:\\.|[^\\)])*)\)\s*Tj", s.decode("latin1")), start=1):
            out.append({"text": "".join(cmap.get(c, c) for c in _unescape(t)), "page": page, "line": n})
    return out


def _after(lines, label):
    i = next((i for i, l in enumerate(lines) if l["text"] == label), None)
    return lines[i + 1] if i is not None and i + 1 < len(lines) else None


def _src(rel, ln, **extra):
    return {"file": rel, "page": ln["page"], "line": ln["line"], "excerpt": ln["text"], **extra}


def read_pdf_bill(rel: str) -> dict:
    stem = rel.rsplit("/", 1)[-1][:-4]
    m = re.search(r"_([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+)$", stem)
    lines = pdf_lines(rel)
    text = " ".join(l["text"] for l in lines)
    total, due = _after(lines, "Total Payable"), _after(lines, "Due Date")
    bank = re.search(r"Sort Code (\d\d-\d\d-\d\d) \| Account Number: (\d{8})", text)
    d = re.search(r"(\d\d)/(\d\d)/(\d{4})", due["text"]) if due else None
    return {
        "id": m.group(1) if m else stem, "supplier": stem[:m.start()] if m else stem,
        "due": f"{d.group(3)}-{d.group(2)}-{d.group(1)}" if d else None,
        "payable_pence": money_pence(re.sub(r"[^\d.]", "", total["text"])) if total else None,
        "sort_code": bank.group(1) if bank else None, "account": bank.group(2) if bank else None,
        "domain": (re.search(r"Email: \S+@([\w.-]+)", text) or [None, None])[1],
        "phone": (re.search(r"Tel: ([\d ]+\d)", text) or [None, None])[1],
        "source": _src(rel, total) if total else {"file": rel, "page": 1},
    }


def manifest_evidence(client_dir) -> dict:
    """A client's supplier evidence from its client.json (#396): bills (bill_pdf, ubl_lines) and emails, as the paths
    these readers take (engine.paths.client_paths)."""
    ev = client_paths(client_dir)["evidence"]
    return {"bills": ev.get("bill_pdf", []) + ev.get("ubl_lines", []), "emails": ev.get("email", [])}


def read_bills(paths) -> list[dict]:
    """Every bill in `paths` once: UBL XML wins where it exists; the PDF copy fills the gaps and is kept as a source."""
    bills = {}
    for rel in sorted(p for p in paths if p.lower().endswith(".pdf")):
        b = read_pdf_bill(rel)
        bills[b["id"]] = {**b, "lines": [], "format": "pdf", "sources": [b["source"]]}
    for rel in sorted(p for p in paths if p.lower().endswith(".xml")):
        x = read_ubl(rel)
        line = next(i for i, t in enumerate((PACK / rel).read_text("utf-8").splitlines(), 1) if "PayableAmount" in t)
        pdf = bills.get(x["id"], {})
        xs = {"file": rel, "line": line, "excerpt": f"PayableAmount {x['payable_pence'] / 100:.2f}"}
        bills[x["id"]] = {**pdf, **{k: v for k, v in x.items() if v is not None}, "format": "ubl+pdf" if pdf else "ubl",
                          "source": xs, "sources": [xs] + pdf.get("sources", [])}
    return sorted(bills.values(), key=lambda b: b["id"])


def known_payees(bills: list[dict]) -> dict:
    """What the bills on file say about each supplier (domains, accounts, phone, open invoices): bank_change's payees."""
    payees, key = {}, payee_keys([b["supplier"] for b in bills])
    for b in bills:
        # As before: the file's first word ("bluebell"), or a Xero contact's whole name. On a first-word clash (#513),
        # the supplier's full name, which the payment run's payee_keys resolves to the same history entry.
        s, clash = b["supplier"], key(b["supplier"]) != payee_key(b["supplier"])
        name = key(s).replace("_", " ") if clash else s.split("_")[0]
        k = payees.setdefault(s if clash else name, {"name": name, "domains": [], "accounts": [], "phone": None,
                                                    "invoices": {}})
        k["domains"] = sorted(set(k["domains"]) | ({b["domain"]} - {None}))
        k["accounts"] = sorted(set(k["accounts"]) | ({f"{b['sort_code']} {b['account']}"} if b.get("account")
                                                     else {b["iban"]} if b.get("iban") else set()))  # Xero IBAN (#429)
        k["phone"] = k["phone"] or b.get("phone")
        k["invoices"][b["id"]] = {"pence": b["payable_pence"], "due": b["due"], "sources": b["sources"], "bill": b}
    return payees


def _cite_line(source: dict, text: str) -> dict:
    """An email source at the first raw line holding `text`; the message itself when none does (an encoded body)."""
    raw = (PACK / source["file"]).read_text("utf-8", errors="replace").splitlines()  # any charset
    whole = re.compile(rf"(?<![A-Za-z0-9]){re.escape(text)}(?![A-Za-z0-9])")  # BCI-5549, never inside BCI-55490
    qp = lambda t: quopri.decodestring(t.encode("utf-8")).decode("utf-8", errors="replace")  # noqa: E731
    for read in (lambda t: t, qp):  # raw first; then quoted-printable decoded, so "=20BCI-5549" matches (#513). Per line: a token soft-wrapped
        # over two lines ("BCI-55=" then "49") matches neither, and the whole message is cited
        if (line := next((i for i, t in enumerate(raw, 1) if whole.search(read(t))), None)) is not None:
            return {"file": source["file"], "message_id": read_eml(source["file"])["message_id"], "line": line,
                    "excerpt": read(raw[line - 1])}
    return source


def payee_alerts(bills: list[dict], emails) -> list[dict]:
    """Emails (paths) that claim to be a supplier but use an unknown domain or new bank details for an open bill."""
    payees = known_payees(bills)
    messages = [{**m, "text": m["subject"] + "\n" + m["text"]}
                for m in (read_eml(p) for p in sorted(emails, key=lambda p: p.rsplit("/", 1)[-1]))]
    alerts = []
    for c in bank_change(messages, payees):
        if not (c["invoice"] and c["new_account"]) or any(a["invoice"] == c["invoice"] for a in alerts):
            continue  # the deal check holds a named invoice that the email asks to pay to new details
        word, b = c["supplier"], payees[c["supplier"]]["invoices"][c["invoice"]]["bill"]
        sent, named = c.get("sender_source") or c["sources"][0], c.get("invoice_source") or c["sources"][0]
        known, new, m = payees[word], c["new_account"].split(" "), read_eml(sent["file"])
        esrc = _cite_line(sent, new[0])  # the sender's email, at the new details
        nsrc = [] if named["file"] == sent["file"] else [_cite_line(named, b["id"])]  # #431: a forward or call-back note names it
        to = f"sort code {new[0]} account {new[1]}" if len(new) == 2 else f"IBAN {new[0]}"
        who, srcs = word.title(), [esrc] + nsrc + b["sources"]
        asks = (f"It asks to be paid to {to}; another message names {b['id']} ({b['due']}) as the bill" if nsrc
                else f"It asks for {b['id']} ({b['due']}) to be paid to {to}")
        alerts.append({
            "id": f"phish.{word}", "severity": c["severity"],
            "title": f"Possible fake supplier email: {who} bank details 'changed'",
            "detail": (f"Sent from {m['domain']}, but {who}'s bills name {', '.join(sorted(known['domains']))}. "
                       f"{asks}; "
                       f"{who}'s invoices name sort code {b['sort_code']} account {b['account']}."),
            "invoice": b["id"], "due": b["due"], "payable_pence": b["payable_pence"],
            "amount": figure(f"alert.{b['id'].lower()}", f"{b['id']} due {b['due']}", b["payable_pence"], srcs,
                             "Payable amount on the bill (e-invoice, PDF copy agrees)"),
            "sender_domain": m["domain"], "known_domains": known["domains"],
            "new_account": c["new_account"], "known_accounts": known["accounts"],
            "action": f"Phone {who} on their known number", "known_phone": known["phone"], "payment_held": True,
            "rule": {"name": "NCSC: business email compromise / payment diversion",
                     "url": "https://www.ncsc.gov.uk/guidance/business-email-compromise"},
            "sources": srcs,
        })
    return alerts


def read_price_list(rel: str) -> dict:
    lines = pdf_lines(rel)
    text = " ".join(l["text"] for l in lines)
    m = re.search(r"from (\d{1,2}) (\w+) (\d{4}) to (\d{1,2}) (\w+)\s+(\d{4})", text)
    ends = date(int(m.group(6)), MONTHS[m.group(5).lower()], int(m.group(4))).isoformat() if m else None
    span = next((l for l in lines if " to " in l["text"] and "from" in l["text"]), lines[0])
    items = []
    for i, l in enumerate(lines[:-2]):
        if re.fullmatch(r"[A-Z]{2}(?:-[A-Z]+)+", l["text"]) and lines[i + 2]["text"].startswith("£"):
            items.append({"code": l["text"], "name": lines[i + 1]["text"].replace(" (per kg)", ""),
                          "unit_pence": money_pence(lines[i + 2]["text"][1:].replace(",", "")),
                          "source": _src(rel, lines[i + 2])})
    return {"file": rel, "ends": ends, "items": items, "source": _src(rel, span)}


def price_checks(bills: list[dict], price_lists) -> dict:
    """Billed unit prices vs each supplier's price list (paths), plus a flag when a list expires."""
    flags, checks = [], []
    for rel in sorted(price_lists):
        pl = read_price_list(rel)
        who = rel.rsplit("/", 1)[-1].split("_")[0]
        if pl["ends"]:
            flags.append({"id": f"price.expiry.{who.lower()}", "ends": pl["ends"],
                          "title": f"{who}'s price list expires {date.fromisoformat(pl['ends']).day} {date.fromisoformat(pl['ends']):%b %Y}",
                          "detail": f"Prices after {pl['ends']} are not agreed; a 12-month fixed sale price needs a review clause.",
                          "rule": {"name": f"{who} price list", "url": None}, "sources": [pl["source"]]})
        listed = {i["name"]: i for i in pl["items"]}
        for b in bills:
            for ln in b["lines"]:
                if b["supplier"].startswith(who.lower()) and ln["name"] in listed:
                    item = listed[ln["name"]]
                    checks.append({"invoice": b["id"], "item": ln["name"], "billed_pence": ln["unit_pence"],
                                   "listed_pence": item["unit_pence"], "ok": ln["unit_pence"] == item["unit_pence"],
                                   "sources": [b["source"], item["source"]]})
    return {"flags": flags, "checks": checks}

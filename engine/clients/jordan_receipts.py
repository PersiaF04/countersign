"""Jordan Lee's receipts chase (#229): the payments the query list asks about (point 4), and what came back.

Writes web/public/data/receipts-jordan-lee.json (receipts.json shape). Run: python -m engine.clients.jordan_receipts
"""
import email
import json
import re
from email import policy
from email.utils import parseaddr, parsedate_to_datetime
from pathlib import Path

from engine.paths import PACK, tag_sources
from engine.build import fig
from engine.catches.missing_receipts import missing_receipts
from engine.clients.jordan_lee import ASSISTANT, usd_rate
from engine.receipts import iso, pdf_strings, pdf_text
from engine.sources import money_pence, read_eml

OUT = Path(__file__).resolve().parents[2] / "web" / "public" / "data" / "receipts-jordan-lee.json"
QUERY = "clients/jordan-lee/email/25_2026-11-27_1125_fiona_query_list.eml"
SCOPE = re.compile(r"TWEENBOX|RENDERFORGE|SPLINECRAFT|PENNINE WORKSTATION")  # query 4: software, rendering, workstation


def cents(text: str) -> int:
    return money_pence(re.sub(r"[^\d.]", "", text.replace("\\001", "")))


def usd_lines() -> list[dict]:
    out = []
    for f in sorted((PACK / "clients/jordan-lee/usd").glob("*.pdf")):
        rel, s = f.relative_to(PACK).as_posix(), pdf_strings(f.relative_to(PACK).as_posix())
        for i, text in enumerate(s):
            if text.startswith("CARD USD - ") and SCOPE.search(text):
                out.append({"date": iso(s[i - 1]), "pence": cents(s[i + 1]), "payee": text[11:], "currency": "USD",
                            "source": {"file": rel, "page": 1, "excerpt": f"{s[i - 1]} {text} {s[i + 1]}"}})
    return out


def gbp_lines() -> list[dict]:
    out = []
    for f in sorted((PACK / "clients/jordan-lee/bank").glob("transactions-*.json")):
        rel, text = f.relative_to(PACK).as_posix(), f.read_text(encoding="utf-8")
        at = [n for n, l in enumerate(text.splitlines(), 1) if '"TransactionInformation"' in l]
        for n, t in zip(at, json.loads(text)["Data"]["Transaction"]):
            info = t["TransactionInformation"]
            if t["CreditDebitIndicator"] == "Debit" and SCOPE.search(info):
                out.append({"date": t["BookingDateTime"][:10], "pence": money_pence(t["Amount"]["Amount"]), "payee": info,
                            "currency": "GBP", "source": {"file": rel, "line": n, "excerpt": info}})
    return out


def read(s: list[str], source: dict) -> dict | None:
    total = next((s[i + 1] for i, x in enumerate(s) if re.match(r"Total (Paid|Charged)", x)), None)
    if not total or "Date" not in s:
        return None
    return {"supplier": s[0], "number": s[s.index("Number") + 1], "date": iso(s[s.index("Date") + 1]),
            "pence": cents(total), "currency": "USD" if "$" in total else "GBP", "source": source}


def on_file() -> list[dict]:
    docs = [read(pdf_strings(rel), {"file": rel, "page": 1}) for rel in
            (f.relative_to(PACK).as_posix() for f in sorted((PACK / "clients/jordan-lee/receipts").glob("*.pdf")))]
    return [d for d in docs if d]


def attachments() -> tuple[dict, list[dict]]:
    with (PACK / ASSISTANT).open("rb") as fh:
        msg = email.message_from_binary_file(fh, policy=policy.default)
    when = parsedate_to_datetime(msg["Date"]).date().isoformat()
    docs = [read(pdf_text(a.get_payload(decode=True)), {"file": ASSISTANT, "message_id": msg["Message-ID"],
                                                        "attachment": a.get_filename()}) for a in msg.iter_attachments()]
    return {"when": when, "source": {"file": ASSISTANT, "message_id": msg["Message-ID"]}}, [d for d in docs if d]


def gbp_figure(n: int, ln: dict) -> dict:
    if ln["currency"] == "GBP":
        return fig(f"receipts.jl{n}", f"{ln['payee']} {ln['date']}", ln["pence"], [ln["source"]], "Foundry Bank card line")
    rate, src = usd_rate(ln["date"])
    return fig(f"receipts.jl{n}", f"{ln['payee']} {ln['date']}", round(ln["pence"] / rate), [ln["source"], src],
               f"${ln['pence'] / 100:,.2f} at HMRC's {ln['date'][:7]} rate of {rate} USD per GBP")


def build() -> dict:
    mail, (reply, sent), held = read_eml(QUERY), attachments(), on_file()
    asked = {"who": parseaddr(mail["from"])[0].split()[0], "when": parsedate_to_datetime(mail["date"]).date().isoformat(), "channel": "email",
             "source": mail["source"]}
    same = lambda docs, ln: [d for d in docs if d["currency"] == ln["currency"]]
    asked_for = [ln for ln in usd_lines() + gbp_lines() if ln["date"] <= asked["when"]]  # later charges weren't asked about
    items = []
    for n, ln in enumerate((ln for ln in asked_for if missing_receipts([ln], same(held, ln))), start=1):
        doc = next((d for d in same(sent, ln) if not missing_receipts([ln], [d])), None)
        status = "ready" if doc else "missing"
        item = {"id": f"jl{n}", "supplier": ln["payee"], "date": ln["date"], "channel": "card",
                "amount": gbp_figure(n, ln), "status": status,
                "receipt": doc and {"file": ASSISTANT, "read": {**doc, "via": "email"}},
                "asked": {k: asked[k] for k in ("who", "when", "channel")},
                "intake": {"asked": asked, "received": doc and {"via": "email", "when": reply["when"], "source": doc["source"]},
                           "matched": bool(doc), "approved": False}}
        if ln["currency"] != "GBP":
            item["foreign"] = {"currency": ln["currency"], "amount": ln["pence"], "display": f"${ln['pence'] / 100:,.2f}"}
        items.append(item)
    used = {i["receipt"]["read"]["source"]["attachment"] for i in items if i["receipt"]}
    extra = [{"name": d["source"]["attachment"], "source": d["source"],
              "why": "already on file" if any(h["number"] == d["number"] for h in held) else "no payment in scope"}
             for d in sent if d["source"]["attachment"] not in used]
    ready = sum(i["status"] == "ready" for i in items)
    return {"client": "jordan-lee", "name": "Jordan Lee", "contact": "Jordan Lee",
            "trigger": {"chat_line": mail["subject"], "source": mail["source"],
                        "when": parsedate_to_datetime(mail["date"]).strftime("%Y-%m-%dT%H:%M:%S")},
            "items": items, "missing": [i["amount"]["display"] for i in items if i["status"] == "missing"],
            "received_unmatched": extra, "checks": {"receipt_attached": [ready, len(items)]}}


def main():
    OUT.write_text(json.dumps(tag_sources(build()), indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()

"""Tab 2: the preparer's queried items matched to bank, card, receipts and this week's WhatsApp."""
import base64
import json
import re
import zlib
from email.utils import parsedate_to_datetime
from pathlib import Path

from engine.bank import read_bank
from engine.paths import PACK, client_paths, sample_client_dir, tag_sources
from engine.build import fig
from engine.firm import load_firm
from engine.sources import money_pence, read_eml

WEEK = "this-week/larkhall"
CHAT = f"{WEEK}/whatsapp/WhatsApp Chat - Maya Fernandes/_chat.txt"
OUT = Path(__file__).resolve().parent.parent / "web" / "public" / "data" / "receipts.json"
ASKED = {"who": load_firm().by_role("preparer").name, "when": "2026-11-27", "channel": "email"}
CHAT_LINE = re.compile(r"^\[(\d{2})/(\d{2})/(\d{4}), [\d:]+\] ([^:]+): (.*)$")
FLOAT_WORDS = ("float", "change tin")


def iso(dmy: str) -> str:
    d, m, y = dmy.split("/")
    return f"{y}-{m}-{d}"


def pdf_strings(rel: str) -> list[str]:
    return pdf_text((PACK / rel).read_bytes())


def pdf_text(raw: bytes) -> list[str]:
    out = []
    for m in re.finditer(rb"stream\r?\n(.*?)endstream", raw, re.S):
        try:
            text = zlib.decompress(base64.a85decode(m.group(1).strip(), adobe=True)).decode("latin1")
        except ValueError:
            continue
        text = text.replace("\\(", "\x01").replace("\\)", "\x02")
        out += [s.replace("\x01", "(").replace("\x02", ")") for s in re.findall(r"\((.*?)\)\s*Tj", text)]
    return out


def amount(text: str) -> int:
    return money_pence(re.sub(r"[^\d.]", "", text.replace("\\001", "")))


def receipt_files(client_dir=None) -> dict:
    """The chase's files from the client's manifest (#484; default the sample client): its bank statements
    (`bank_csv` evidence) and `files`: `card` and `receipts` (folders of PDFs) and `query` (the preparer's email)."""
    p = client_paths(client_dir or sample_client_dir())
    return {"client": p["manifest"]["id"], "bank": p["evidence"]["bank_csv"], **p["files"]}


def queries() -> list[dict]:
    mail = read_eml(receipt_files()["query"])
    text, src = mail["text"], mail["source"]
    found = []
    for m in re.finditer(r"GBP ([\d,.]+) ([\w ]+?) on (\d{1,2}) (\w+) \(([^)]+)\)", text):
        month = {"October": "10", "November": "11", "September": "09"}[m.group(4)]
        found.append({"amount": amount(m.group(1)), "date": f"2026-{month}-{int(m.group(3)):02d}",
                      "supplier": m.group(5), "source": src})
    for m in re.finditer(r"(\d{2}/\d{2}/\d{4}): ([A-Z ]+) \(£([\d.]+), card ending (\d{4})\)", text):
        found.append({"amount": amount(m.group(3)), "date": iso(m.group(1)), "supplier": m.group(2),
                      "card": m.group(4), "source": src})
    return found


def statement_lines() -> list[dict]:
    lines, files = [], receipt_files()
    for rel in sorted(files["bank"]):
        for r in read_bank(rel):
            lines.append({"channel": "bank", "date": r["date"], "pence": r["out"],
                          "text": r["description"], "source": r["source"]})
    for f in sorted((PACK / files["card"]).glob("*.pdf")):
        rel = f"{files['card']}/{f.name}"
        s = pdf_strings(rel)
        for i in range(len(s) - 2):
            if re.fullmatch(r"\d{2}/\d{2}/\d{4}", s[i]) and re.fullmatch(r"(?:\\001)?[\d,]+\.\d{2}", s[i + 2]):
                lines.append({"channel": "card", "date": iso(s[i]), "pence": amount(s[i + 2]),
                              "text": s[i + 1], "source": {"file": rel, "page": 1}})
    return lines


def receipt_pdfs() -> list[dict]:
    found = []
    folder = receipt_files()["receipts"]
    for f in sorted((PACK / folder).glob("*.pdf")):
        rel = f"{folder}/{f.name}"
        s = pdf_strings(rel)
        if "Paid" in s and "Date" in s:
            found.append({"file": rel, "read": {"supplier": s[0], "date": iso(s[s.index("Date") + 1]),
                                                "pence": amount(s[s.index("Paid") + 1]), "source": {"file": rel, "page": 1}}})
    return found


def chat() -> list[dict]:
    msgs = []
    for n, line in enumerate((PACK / CHAT).read_text(encoding="utf-8").splitlines(), start=1):
        m = CHAT_LINE.match(line)
        if m:
            msgs.append({"line": n, "date": f"{m[3]}-{m[2]}-{m[1]}", "who": m[4], "text": m[5].strip("\u200e ")})
    return msgs


def whatsapp_receipts() -> list[dict]:
    msgs, found = chat(), []
    for prev, msg in zip(msgs, msgs[1:]):
        att = re.match(r"<attached: (.+\.jpg)>", prev["text"])
        cap = re.search(r"\(([^)]+) £([\d,.]+)\)", msg["text"])
        if att and cap and prev["line"] + 1 == msg["line"]:
            photo = f"{CHAT.rsplit('/', 1)[0]}/{att[1]}"
            found.append({"file": photo, "when": msg["date"], "read": {"supplier": cap[1], "pence": amount(cap[2]), "via": "whatsapp",
                                                  "source": {"file": CHAT, "line": msg["line"]}, "excerpt": msg["text"]}})
    return found


def explanation(q: dict) -> dict | None:
    if "ATM" not in q["supplier"]:
        return None
    for f in sorted((PACK / WEEK / "transcripts").glob("*.txt")):
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), start=1):
            if any(w in line.lower() for w in FLOAT_WORDS) and ("three hundred" in line or "300" in line):
                return {"text": "Stall float (change tin), not spent", "source": {"file": f.relative_to(PACK).as_posix(), "line": n},
                        "excerpt": line.strip()}
    return None


def intake(q: dict, line: dict | None, receipt: dict | None, status: str) -> dict:
    """Where each queried item is: asked, received (which channel, when), matched to the statement, approved."""
    got = receipt and {"via": receipt["read"].get("via", "folder"), "when": receipt.get("when"),
                       "source": receipt["read"]["source"]}
    return {"asked": {**ASKED, "source": q["source"]}, "received": got or None,
            "matched": bool(receipt and line and receipt["read"]["pence"] == line["pence"]), "approved": status == "approved"}


def build() -> dict:
    lines, pdfs, wa = statement_lines(), receipt_pdfs(), whatsapp_receipts()
    items, attached, amt_ok, date_ok = [], 0, 0, 0
    for n, q in enumerate(queries(), start=1):
        word = q["supplier"].split()[-1].upper()
        hits = [ln for ln in lines if ln["pence"] == q["amount"] and word in ln["text"]
                and (ln["channel"] == "card") == ("card" in q)]
        line = next((ln for ln in hits if ln["date"] == q["date"]), hits[0] if hits else None)
        receipt = next((r for r in pdfs if r["read"]["pence"] == q["amount"] and r["read"]["date"] == q["date"]
                        and r["read"]["supplier"].upper() in q["supplier"]), None)
        receipt = receipt or next((r for r in wa if r["read"]["pence"] == q["amount"]
                                   and r["read"]["supplier"].upper() == q["supplier"]), None)
        why = explanation(q)
        status = "ready" if receipt else "explained" if why else "missing"
        srcs = [line["source"]] if line else []
        item = {"id": f"q{n}", "supplier": q["supplier"], "date": q["date"],
                "channel": line["channel"] if line else ("card" if "card" in q else "bank"),
                "amount": fig(f"receipts.q{n}", f"{q['supplier']} {q['date']}", q["amount"], srcs + [q["source"]],
                              f"{ASKED['who']}'s queried amount, matched to the statement line"),
                "status": status, "receipt": receipt, "asked": dict(ASKED), "intake": intake(q, line, receipt, status)}
        if why:
            item["explanation"] = why
        items.append(item)
        attached += bool(receipt)
        amt_ok += bool(line) and (not receipt or receipt["read"]["pence"] == line["pence"])
        date_ok += bool(line) and line["date"] == q["date"]
    files = receipt_files()
    total, mail = len(items), read_eml(files["query"])
    who = {"client": files["client"], "name": mail["subject"].split(" - ")[0],
           "contact": CHAT.split("WhatsApp Chat - ")[1].split("/")[0],
           "trigger": {"chat_line": mail["subject"], "source": mail["source"],
                       "when": parsedate_to_datetime(mail["date"]).strftime("%Y-%m-%dT%H:%M:%S")}}
    who["intake"] = f"intake-{who['client']}.json"
    return {**who, "items": items, "missing": [i["amount"]["display"] for i in items if i["status"] == "missing"],
            "checks": {"receipt_attached": [attached, total], "amount_match": [amt_ok, total], "date_match": [date_ok, total]}}


def write(path: Path = OUT) -> dict:
    data = tag_sources(build())
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    return data


if __name__ == "__main__":
    print(json.dumps(write()["checks"]))

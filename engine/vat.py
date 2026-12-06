"""VAT check: sales invoice lines (PDF), Maya's VAT tab (xlsx) and market till hot drinks. Stdlib only."""
import base64
import csv
import re
import xml.etree.ElementTree as ET
import zipfile
import zlib
from fractions import Fraction

from engine.bank import pence
from engine.paths import PACK, client_paths, sample_client_dir

STANDARD = re.compile(r"rental|cups|papers|syrup", re.I)  # consumables and machine rental: 20%
RULE_HOT = {"name": "HMRC VFOOD4220: hot drinks are standard-rated (VAT Notice 701/14)",
            "url": "https://www.gov.uk/hmrc-internal-manuals/vat-food/vfood4220"}
RULE_BEANS = {"name": "HMRC VFOOD7720: coffee beans are zero-rated (VAT Notice 701/14)",
              "url": "https://www.gov.uk/hmrc-internal-manuals/vat-food/vfood7720"}


def _stream(obj: bytes) -> bytes:
    m = re.search(rb"stream\r?\n(.*?)\r?\nendstream", obj, re.S)
    data = m.group(1)
    for f in re.findall(rb"/(ASCII85Decode|FlateDecode)", obj[:m.start()]):
        data = base64.a85decode(data.strip().removesuffix(b"~>")) if f == b"ASCII85Decode" else zlib.decompress(data)
    return data


def _cmap(data: bytes) -> dict:
    out = {}
    for blk in re.findall(rb"beginbfchar(.*?)endbfchar", data, re.S):
        for a, b in re.findall(rb"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", blk):
            out[int(a, 16)] = chr(int(b, 16))
    for blk in re.findall(rb"beginbfrange(.*?)endbfrange", data, re.S):
        for a, b, c in re.findall(rb"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>", blk):
            for i in range(int(a, 16), int(b, 16) + 1):
                out[i] = chr(int(c, 16) + i - int(a, 16))
    return out


def _literal(raw: bytes) -> bytes:
    raw = re.sub(rb"\\([0-7]{1,3})", lambda m: bytes([int(m.group(1), 8) & 0xFF]), raw)
    return re.sub(rb"\\(.)", rb"\1", raw)


def pdf_text(rel: str) -> list[str]:
    """Text runs in drawing order (single-byte codes mapped through each font's /ToUnicode)."""
    objs = {int(m.group(1)): m.group(2) for m in re.finditer(rb"(\d+) 0 obj(.*?)endobj", (PACK / rel).read_bytes(), re.S)}
    fonts = {}
    for obj in objs.values():
        for name, ref in re.findall(rb"/(F[\w+]*) (\d+) 0 R", obj):
            tu = re.search(rb"/ToUnicode (\d+) 0 R", objs.get(int(ref), b""))
            fonts[name.decode()] = _cmap(_stream(objs[int(tu.group(1))])) if tu else {}
    runs, font = [], {}
    for page in (o for o in objs.values() if b"/Type /Page\n" in o or b"/Type /Page\r" in o):
        content = _stream(objs[int(re.search(rb"/Contents (\d+) 0 R", page).group(1))])
        for m in re.finditer(rb"/(\S+) [\d.]+ Tf|\[((?:\\.|[^\]])*)\]\s*TJ|\(((?:\\.|[^\\)])*)\)\s*Tj", content):
            if m.group(1):
                font = fonts.get(m.group(1).decode(), {})
                continue
            parts = re.findall(rb"\(((?:\\.|[^\\)])*)\)", m.group(2)) if m.group(2) is not None else [m.group(3)]
            runs.append("".join(font.get(b, chr(b)) for p in parts for b in _literal(p)))
    return runs


def invoice_lines(rel: str) -> dict:
    t = pdf_text(rel)
    start, end = t.index("Gross") + 1, t.index("VAT SUMMARY")
    lines, desc = [], []
    i = start
    while i < end:
        if re.fullmatch(r"\d+%", t[i]):
            name = " ".join(desc[:-2])
            net, vat = pence(t[i + 1][1:]), pence(t[i + 2][1:])
            rate = 20 if STANDARD.search(name) else 0
            lines.append({"desc": name, "rate": int(t[i][:-1]), "net_pence": net, "vat_pence": vat,
                          "correct_rate": rate, "correct_vat_pence": round(net * rate / 100),
                          "source": {"file": rel, "page": 1, "line": i + 1, "excerpt": f"{name} {t[i]} VAT {t[i + 2]}"}})
            desc, i = [], i + 3
        else:
            desc.append(t[i])
        i += 1
    return {"id": t[t.index("Number") + 1], "currency": t[t.index("Currency") + 1], "lines": lines,
            "total_vat_pence": pence(t[t.index("Total VAT") + 1][1:]), "source": {"file": rel, "page": 1}}


def read_xlsx(rel: str) -> dict:
    """{sheet name: {cell: value}} from the xlsx zip XML; numbers stay as text."""
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
          "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}
    with zipfile.ZipFile(PACK / rel) as z:
        shared = ["".join(t.text or "" for t in si.iter(f"{{{ns['m']}}}t"))
                  for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", ns)]
        rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
        out = {}
        for sh in ET.fromstring(z.read("xl/workbook.xml")).iter(f"{{{ns['m']}}}sheet"):
            target = rels[sh.get(f"{{{ns['r']}}}id")].lstrip("/").removeprefix("xl/")
            cells = {}
            for c in ET.fromstring(z.read(f"xl/{target}")).iter(f"{{{ns['m']}}}c"):
                v = c.find("m:v", ns)
                if v is not None:
                    cells[c.get("r")] = shared[int(v.text)] if c.get("t") == "s" else v.text
            out[sh.get("name")] = cells
    return out


def vat_files(client_dir=None) -> dict:
    """The client's manifest `files` (#484; default the sample client): `sales_invoices` (folder of LCR-*.pdf),
    `spreadsheet` (the client's xlsx) and `till` (TillPoint item exports)."""
    return client_paths(client_dir or sample_client_dir())["files"]


def till_hot_drinks(till) -> dict:
    gross, sources = 0, []
    for rel in [till] if isinstance(till, str) else till:  # one export may be given as a plain path
        with (PACK / rel).open(newline="", encoding="utf-8-sig") as fh:
            rows = [(i, r) for i, r in enumerate(csv.DictReader(fh), start=2) if r["Category"] == "Hot Drinks"]
        gross += sum(pence(r["Gross Sales"].lstrip("£")) for _, r in rows)
        sources.append({"file": rel, "row": rows[0][0], "excerpt": f"{len(rows)} Hot Drinks rows, Tax column blank"})
    return {"gross_pence": gross, "vat_pence": round(Fraction(gross, 6)), "sources": sources}


def check(client_dir=None) -> dict:
    f = vat_files(client_dir)
    invoices = [invoice_lines(f"{f['sales_invoices']}/{p.name}") for p in sorted((PACK / f["sales_invoices"]).glob("LCR-*.pdf"))]
    lines = [ln for inv in invoices for ln in inv["lines"]]
    wb = read_xlsx(f["spreadsheet"])
    vat = {k: pence(wb["VAT"][k]) for k in ("B4", "B5", "B7", "B9")}
    hot = till_hot_drinks(f["till"])
    over = hot["vat_pence"] - vat["B5"]
    return {"invoices": invoices, "wrong_lines": [ln for ln in lines if ln["vat_pence"] != ln["correct_vat_pence"]],
            "sales_vat_pence": sum(ln["vat_pence"] for ln in lines), "sheet": vat, "sales_tab_vat_pence": pence(wb["Sales"]["F81"]),
            "market_card_gross_pence": pence(wb["Market"]["B18"]), "hot": hot, "overstated_pence": over,
            "refund_correct_pence": -(vat["B9"] + over)}


def vat_flag(client_dir=None) -> dict:
    c, sheet = check(client_dir), vat_files(client_dir)["spreadsheet"]
    p = c["overstated_pence"]
    display = f"£{p / 100:,.2f}"
    srcs = c["hot"]["sources"] + [{"file": sheet, "cell": "VAT!B5", "excerpt": "Output VAT - Saturday Market 0 (All coffee 0%?)"},
                                  {"file": sheet, "cell": "Market!E18", "excerpt": "Market VAT column total 0"}]
    return {"id": "vat.refund_overstated", "title": f"VAT refund overstated by at least {display}",
            "detail": (f"Maya's VAT tab treats the Saturday market as 0%, but hot drinks are 20%. Card hot-drink takings "
                       f"£{c['hot']['gross_pence'] / 100:,.2f} × 1/6 = {display} of output VAT missing (cash takings aren't "
                       f"itemised, so this is a floor). Wholesale invoice VAT is correct line by line."),
            "rule": RULE_HOT, "sources": srcs,
            "amount": {"id": "vat.overstated", "label": "Output VAT missing on market hot drinks (Sep–Nov)", "pence": p,
                       "display": display, "sources": srcs, "how": "TillPoint Hot Drinks gross × 1/6 minus VAT!B5"}}

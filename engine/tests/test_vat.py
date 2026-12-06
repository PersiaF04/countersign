from engine.paths import PACK
from engine.vat import check, invoice_lines, read_xlsx, till_hot_drinks, vat_files, vat_flag

INVOICES, SHEET = vat_files()["sales_invoices"], vat_files()["spreadsheet"]  # #484: from Larkhall's manifest


def test_pdf_extractor_reads_lcr1201_lines():
    inv = invoice_lines(f"{INVOICES}/LCR-1201.pdf")
    assert inv["id"] == "LCR-1201" and inv["currency"] == "GBP"
    assert [(ln["rate"], ln["net_pence"], ln["vat_pence"]) for ln in inv["lines"]] == [(0, 30750, 0), (0, 20000, 0), (20, 16200, 3240)]
    assert inv["lines"][0]["desc"] == "Stockwell Sunrise Filter Blend (1 kg)"
    assert inv["lines"][2]["desc"] == "Compostable 12oz Takeaway Cups & Lids (box of 500)"


def test_xlsx_vat_tab():
    vat = read_xlsx(SHEET)["VAT"]
    assert vat["B4"] == "1366.2" and vat["B5"] == "0" and vat["B9"] == "-2132.2"


def test_wholesale_vat_correct_per_line_and_matches_sheet():
    c = check()
    assert len(c["invoices"]) == 75 and sum(len(i["lines"]) for i in c["invoices"]) == 215
    assert c["wrong_lines"] == []
    assert all(sum(ln["vat_pence"] for ln in i["lines"]) == i["total_vat_pence"] for i in c["invoices"])
    assert c["sales_vat_pence"] == c["sales_tab_vat_pence"] == c["sheet"]["B4"] == 136_620


def test_refund_overstated_by_at_least_828():
    c = check()
    assert c["hot"]["gross_pence"] == 496_880
    assert till_hot_drinks(vat_files()["till"][0])["sources"] == till_hot_drinks(vat_files()["till"][:1])["sources"]
    assert c["market_card_gross_pence"] == 911_980
    assert c["overstated_pence"] == 82_813 >= 82_800
    assert c["refund_correct_pence"] == 130_407


def test_flag_sources_exist():
    f = vat_flag()
    assert f["amount"]["display"] == "£828.13" and f["rule"]["url"].startswith("https://www.gov.uk/")
    for s in f["sources"]:
        assert (PACK / s["file"]).exists()

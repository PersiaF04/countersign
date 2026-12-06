from engine.paths import PACK
from engine.receipts import OUT, build, write


def items():
    return {i["amount"]["pence"]: i for i in build()["items"]}


def test_seven_queries_and_exact_missing_list():
    data = build()
    assert len(data["items"]) == 7
    missing = [i["amount"]["pence"] for i in data["items"] if i["status"] == "missing"]
    assert missing == [8400, 8280, 14400, 9240]
    assert data["missing"] == ["£84.00", "£82.80", "£144.00", "£92.40"]


def test_client_and_trigger_come_from_the_pack():
    data = build()
    assert (data["client"], data["name"], data["contact"]) == ("larkhall", "Larkhall Coffee Roasters", "Maya Fernandes")
    assert data["trigger"]["when"] == "2026-11-27T14:15:00"
    assert data["trigger"]["source"]["message_id"] == "<kk-ql-lar-20261127@keane-keith.test>"


def test_300_is_the_stall_float():
    q = items()[30000]
    assert q["status"] == "explained" and q["channel"] == "bank" and q["receipt"] is None
    assert "float" in q["explanation"]["text"].lower()
    assert q["explanation"]["source"]["file"].startswith("this-week/larkhall/transcripts/")
    assert q["amount"]["sources"][0] == {"file": "clients/larkhall/bank/2026-11.csv", "row": 31}


def test_whatsapp_receipts_attached():
    by = items()
    for pence in (6840, 12600):
        q = by[pence]
        assert q["status"] == "ready" and q["channel"] == "card"
        assert q["receipt"]["read"]["via"] == "whatsapp" and q["receipt"]["read"]["pence"] == pence
        assert "/whatsapp/" in q["receipt"]["file"] and q["receipt"]["file"].endswith(".jpg")


def test_checks_and_asked():
    data = build()
    assert data["checks"] == {"receipt_attached": [2, 7], "amount_match": [7, 7], "date_match": [7, 7]}
    assert all(i["asked"] == {"who": "Tom", "when": "2026-11-27", "channel": "email"} for i in data["items"])


def test_deterministic(tmp_path):
    a, b = tmp_path / "a.json", tmp_path / "b.json"
    write(a), write(b)
    assert a.read_bytes() == b.read_bytes()
    assert OUT.read_bytes() == a.read_bytes()


def test_every_source_exists():
    for i in build()["items"]:
        located = list(i["amount"]["sources"])
        files = [s["file"] for s in located]
        if i["receipt"]:
            located.append(i["receipt"]["read"]["source"])
            files += [i["receipt"]["file"], i["receipt"]["read"]["source"]["file"]]
        if "explanation" in i:
            located.append(i["explanation"]["source"])
        assert len(i["amount"]["sources"]) >= 2
        assert all({"row", "page", "line", "message_id"} & s.keys() for s in located)
        assert all((PACK / s["file"]).is_file() for s in located) and all((PACK / f).is_file() for f in files)


def test_intake_per_item():
    by = items()
    for pence in (6840, 12600):
        i = by[pence]["intake"]
        assert i["received"]["via"] == "whatsapp" and i["received"]["when"] == "2026-12-02"
        assert i["received"]["source"]["file"].endswith("_chat.txt") and i["matched"] and not i["approved"]
    for pence in (8400, 8280, 14400, 9240, 30000):
        i = by[pence]["intake"]
        assert i["received"] is None and not i["matched"]
    for i in build()["items"]:
        assert i["intake"]["asked"]["source"]["message_id"] == "<kk-ql-lar-20261127@keane-keith.test>"
        assert (PACK / i["intake"]["asked"]["source"]["file"]).is_file()

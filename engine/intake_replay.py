"""Recorded intake run for the web (no live store there yet): Larkhall's WhatsApp photos -> intake -> match_pending.
Each proposal keeps the engine's match_id and gains the original file's pack path (samples/keane-keith/pack) and the matcher's reason."""
import json
import tempfile
from pathlib import Path

from engine import receipts
from engine.bank import PACK
from engine.catches.missing_receipts import WINDOW, _days
from engine.evidence import FileEvidenceStore
from engine.intake import intake, match_pending

OUT = Path(__file__).resolve().parent.parent / "web" / "public" / "data" / "intake-larkhall.json"


def _reason(ln: dict, doc: dict) -> tuple[str, str]:
    same = "Same amount to the penny and the supplier name matches the statement"
    if doc["date"] is None:
        return "medium", f"{same}; the receipt is undated, so its date is not checked"
    return "high", f"{same}; dated {_days(ln['date'], doc['date'])} day(s) from the payment (window {WINDOW})"


def build() -> dict:
    bank = [{"date": i["date"], "pence": i["amount"]["pence"], "payee": i["supplier"], "source": i["amount"]["sources"][0]}
            for i in receipts.build()["items"]]
    with tempfile.TemporaryDirectory() as d:
        s, files = FileEvidenceStore(d), {}
        for r in receipts.whatsapp_receipts():
            got = intake(s, "firm", "larkhall", channel="whatsapp", file_bytes=(PACK / r["file"]).read_bytes(),
                         filename=r["file"].rsplit("/", 1)[-1], read={"ok": True, "replayed": False, **r["read"]})
            files[got["file_id"]] = r
        out = match_pending(s, "firm", "larkhall", bank)
    for p in out["proposals"]:
        r = files[p["document"]["file_id"]]
        p["document"].update(file=r["file"], source=r["read"]["source"], excerpt=r["read"]["excerpt"])
        p["confidence"], p["reason"] = _reason(p["line"], p["document"])
    return {"replayed": True, "client": "larkhall", **out}


if __name__ == "__main__":
    OUT.write_text(json.dumps(build(), indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")

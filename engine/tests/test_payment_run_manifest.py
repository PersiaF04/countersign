"""#396: the payment-run check reads bills and bank-change emails from any client's manifest, not one client's folder."""
import json
import shutil
from datetime import date

from engine.paths import PACK
from engine.payment_run import report


def test_another_clients_diverted_bill_is_held_from_its_own_manifest(tmp_path):
    client, bill = tmp_path / "clients" / "acme", "bluebell_coffee_imports_BCI-5549.pdf"  # the name is the supplier
    (client / "in").mkdir(parents=True)
    shutil.copy(PACK / "clients/larkhall/bills" / bill, client / "in" / bill)
    shutil.copy(PACK / "clients/larkhall/email/2026-11-20_1018_bluebell_bank_update.eml", client / "in" / "ask.eml")
    ev = [{"kind": "document", "path": f"clients/acme/in/{bill}", "parser": "bill_pdf"},
          {"kind": "message", "path": "clients/acme/in/ask.eml", "parser": "email"}]
    (client / "client.json").write_text(json.dumps({"schemaVersion": 1, "id": "acme", "firmId": "f", "name": "Acme",
                                                    "checks": [], "evidence": ev}), "utf-8")
    (client / "run.csv").write_text("payee,sort_code,account,amount\nBluebell Coffee,12-39-99,99887766,4324.00\n", "utf-8")
    (ln,) = report(client, client / "run.csv", date(2026, 12, 7), tmp_path / "store")["lines"]
    assert ln["status"] == "hold" and [r["code"] for r in ln["reasons"]][:2] == ["bank_details_differ", "bank_change_request"]
    cited = {(s["file"], s.get("root")) for r in ln["reasons"] for s in r["sources"]}
    assert {(f"clients/acme/in/{bill}", "firm"), ("clients/acme/in/ask.eml", "firm")} <= cited
    assert not any("larkhall" in f for f, _ in cited)

"""`python -m engine xero sync` end to end on fixtures through a fake transport: no network (#342)."""
import json
from pathlib import Path

import pytest

from engine.connectors import xero_client as xc
from engine.connectors.xero_sync import sync
from engine.evidence import FileEvidenceStore
from engine.evidence_sqlite import SqliteEvidenceStore

FX = Path(__file__).parent / "fixtures" / "xero"


def page(name):
    return json.loads((FX / name).read_text("utf-8"))


class Xero:
    """A fake Xero: the token endpoint, then each collection's pages; 304 when asked for changes only."""

    def __init__(self, changed=True):
        self.changed, self.seen = changed, []

    def __call__(self, method, url, headers, body=None):
        self.seen.append(headers)
        if url == xc.TOKEN_URL:
            return 200, {}, json.dumps({"access_token": "AT", "refresh_token": "RT-next", "expires_in": 1800}).encode()
        if "If-Modified-Since" in headers and not self.changed:
            return 304, {}, b""
        name = {"BankTransactions": "bank_transactions_p1.json", "Invoices": "invoices.json", "Contacts": "contacts.json"}
        return 200, {}, json.dumps(page(name[url.split("/")[-1].split("?")[0]])).encode()


@pytest.fixture
def client(tmp_path, monkeypatch):
    (d := tmp_path / "client").mkdir()
    (d / "client.json").write_text(json.dumps({"schemaVersion": 1, "id": "c1", "firmId": "f1", "xero": {"tenantId": "T-1"}}))
    for k, v in {"XERO_CLIENT_ID": "cid", "XERO_CLIENT_SECRET": "sec", "XERO_REFRESH_TOKEN": "RT0",
                 "XERO_TOKEN_FILE": str(tmp_path / "tokens.json")}.items():
        monkeypatch.setenv(k, v)
    return d


def test_sync_stores_rows_rotates_token_and_is_idempotent(client, tmp_path):
    assert sync(client, store_dir := tmp_path / "store", Xero()) == {"bank-transactions": 2, "invoices": 2}
    assert json.loads((tmp_path / "tokens.json").read_text())["refresh_token"] == "RT-next"
    store = FileEvidenceStore(store_dir / ".xero")
    bill = [r for r in store.rows("f1", "c1", "document") if r.fields["doc_type"] == "bill"][0]
    assert bill.fields["payee_bank"]["account"] == "63019284" and bill.fields["source"]["system"] == "xero"
    before = len(store.rows("f1", "c1", history=True))
    assert FileEvidenceStore(store_dir).rows("f1", "c1") == []  # kept apart from the rows `engine run` checks read
    fake = Xero(changed=False)
    assert sync(client, store_dir, fake) == {"bank-transactions": 2, "invoices": 2}
    assert all(h["xero-tenant-id"] == "T-1" and "If-Modified-Since" in h for h in fake.seen[1:])
    assert len(store.rows("f1", "c1", history=True)) == before  # nothing changed, nothing added


def test_sync_needs_a_token_file(client, monkeypatch, tmp_path):
    monkeypatch.delenv("XERO_TOKEN_FILE")
    with pytest.raises(xc.XeroError, match="XERO_TOKEN_FILE"):
        sync(client, tmp_path / "store", Xero())


def test_sync_without_a_store_dir_goes_to_the_db_beside_countersign_db(client, tmp_path, monkeypatch):
    """#444: with COUNTERSIGN_DB set, the sync picks its store the way engine run does: <db>.xero."""
    monkeypatch.setenv("COUNTERSIGN_DB", str(tmp_path / "c.db"))
    assert sync(client, None, Xero()) == {"bank-transactions": 2, "invoices": 2}
    assert len(SqliteEvidenceStore(tmp_path / "c.db.xero").rows("f1", "c1", "transaction")) == 2
    monkeypatch.delenv("COUNTERSIGN_DB")
    tokens, fake = (tmp_path / "tokens.json").read_text(), Xero()
    with pytest.raises(ValueError, match="--store or COUNTERSIGN_DB"):
        sync(client, None, fake)
    assert fake.seen == [] and (tmp_path / "tokens.json").read_text() == tokens  # no refresh, token not rotated

"""Xero OAuth2 helpers and paginated fetch through a fake transport: no network (#342)."""
import base64
import json
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path

import pytest

from engine.connectors import xero_client as xc

FX = Path(__file__).parent / "fixtures" / "xero"


class Fake:
    """Answers each (method, url-prefix) with queued (status, body) replies and records every call."""

    def __init__(self, replies):
        self.replies, self.calls = list(replies), []

    def __call__(self, method, url, headers, body=None):
        self.calls.append((method, url, headers, body))
        status, payload = self.replies.pop(0)
        return status, {}, payload if isinstance(payload, bytes) else json.dumps(payload).encode()


def test_auth_url_asks_for_read_only_scopes():
    q = urllib.parse.parse_qs(urllib.parse.urlsplit(xc.auth_url("cid", "http://localhost:8765/cb", "s1")).query)
    assert q["scope"] == ["accounting.banktransactions.read accounting.invoices.read accounting.contacts.read offline_access"]
    assert (q["response_type"], q["client_id"], q["redirect_uri"], q["state"]) == (["code"], ["cid"], ["http://localhost:8765/cb"], ["s1"])


def test_code_exchange_and_refresh_use_basic_auth():
    fake = Fake([(200, {"access_token": "AT1", "refresh_token": "RT1", "expires_in": 1800}),
                 (200, {"access_token": "AT2", "refresh_token": "RT2", "expires_in": 1800})])
    tok = xc.exchange_code("CODE", "http://localhost:8765/cb", "cid", "sec", transport=fake)
    assert tok["access_token"] == "AT1" and tok["refresh_token"] == "RT1" and tok["expires_at"] > 0
    assert xc.refresh("RT1", "cid", "sec", transport=fake)["refresh_token"] == "RT2"
    (m, url, headers, body), second = fake.calls
    assert m == "POST" and url == xc.TOKEN_URL and headers["Authorization"] == "Basic " + base64.b64encode(b"cid:sec").decode()
    assert urllib.parse.parse_qs(body.decode())["grant_type"] == ["authorization_code"]
    assert urllib.parse.parse_qs(second[3].decode()) == {"grant_type": ["refresh_token"], "refresh_token": ["RT1"]}


def test_token_errors_never_echo_the_body():
    fake = Fake([(400, {"error": "invalid_grant", "echo": "RT-SECRET"}), (500, b"<html>RT-SECRET</html>")])
    with pytest.raises(xc.XeroError, match=r"400 \(invalid_grant\)") as e:
        xc.refresh("RT-SECRET", "cid", "sec", transport=fake)
    assert "RT-SECRET" not in str(e.value)
    with pytest.raises(xc.XeroError, match=r"500 \(unknown\)"):
        xc.refresh("RT-SECRET", "cid", "sec", transport=fake)


def test_fetch_pages_with_tenant_and_if_modified_since():
    pages = [json.loads((FX / f"bank_transactions_p{n}.json").read_text("utf-8")) for n in (1, 2)]
    fake = Fake([(200, pages[0]), (200, pages[1])])
    got = xc.fetch("BankTransactions", "T-1", "AT", since=datetime(2026, 11, 30, 9, tzinfo=timezone.utc),
                   transport=fake, page_size=2)
    assert got == pages and len(fake.calls) == 2  # pageCount 2 stops it even though page 2 is full
    (_, url1, h, _), (_, url2, _, _) = fake.calls
    assert h["xero-tenant-id"] == "T-1" and h["If-Modified-Since"] == "2026-11-30T09:00:00"
    assert url1.endswith("BankTransactions?page=1&pageSize=2") and url2.endswith("page=2&pageSize=2")


def test_fetch_stops_on_short_page_or_not_modified_and_raises_on_errors():
    fake = Fake([(200, {"Invoices": [{"InvoiceID": "x"}]})])
    assert len(xc.fetch("Invoices", "T", "AT", transport=fake)) == 1 and "If-Modified-Since" not in fake.calls[0][2]
    assert xc.fetch("Contacts", "T", "AT", transport=Fake([(304, b"")])) == []
    with pytest.raises(xc.XeroError, match="429"):
        xc.fetch("Contacts", "T", "AT", transport=Fake([(429, b"")]))


def test_tokens_from_env_then_file(tmp_path, monkeypatch):
    monkeypatch.delenv("XERO_TOKEN_FILE", raising=False)
    monkeypatch.setenv("XERO_REFRESH_TOKEN", "RT0")
    assert xc.load_tokens() == {"refresh_token": "RT0"}
    monkeypatch.setenv("XERO_TOKEN_FILE", str(tmp_path / "xero-tokens.json"))
    xc.save_tokens({"refresh_token": "RT9", "access_token": "AT9", "expires_at": 1})
    assert xc.load_tokens()["refresh_token"] == "RT9" and not list(tmp_path.glob("*.part"))

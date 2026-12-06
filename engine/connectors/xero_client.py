"""Xero OAuth2 (authorization-code flow) and a read-only paginated fetch, urllib only (#342).

Every call goes through a `transport(method, url, headers, body) -> (status, headers, bytes)`, so tests inject a
fake and no test touches the network. Tokens never reach a log, an exception message or a repr.
"""
import base64
import json
import os
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

AUTH_URL = "https://login.xero.com/identity/connect/authorize"
TOKEN_URL = "https://identity.xero.com/connect/token"
CONNECTIONS_URL = "https://api.xero.com/connections"
API = "https://api.xero.com/api.xro/2.0/"
# Granular scopes, required for apps created from 2 March 2026; older apps may set XERO_SCOPES to the broad
# "accounting.transactions.read accounting.contacts.read offline_access" until Xero retires it.
SCOPES = "accounting.banktransactions.read accounting.invoices.read accounting.contacts.read offline_access"
COLLECTIONS = {"BankTransactions": "BankTransactionID", "Invoices": "InvoiceID", "Contacts": "ContactID"}


class XeroError(RuntimeError):
    pass


def urllib_transport(method, url, headers, body=None):
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers or {}), e.read()


def auth_url(client_id: str, redirect_uri: str, state: str, scopes: str = SCOPES) -> str:
    """The consent URL to open in a browser; Xero redirects back with ?code=...&state=..."""
    q = {"response_type": "code", "client_id": client_id, "redirect_uri": redirect_uri, "scope": scopes, "state": state}
    return AUTH_URL + "?" + urllib.parse.urlencode(q)


def _token_call(form: dict, client_id: str, client_secret: str, transport) -> dict:
    basic = base64.b64encode(f"{client_id}:{client_secret}".encode()).decode()
    headers = {"Authorization": "Basic " + basic, "Content-Type": "application/x-www-form-urlencoded"}
    status, _, body = transport("POST", TOKEN_URL, headers, urllib.parse.urlencode(form).encode())
    if status != 200:  # name only Xero's error code: the body could echo a code or token
        try:
            err = str(json.loads(body).get("error", "unknown"))[:40]
        except (ValueError, AttributeError):
            err = "unknown"
        raise XeroError(f"Xero token endpoint returned {status} ({err})")
    tok = json.loads(body)
    return {"access_token": tok["access_token"], "refresh_token": tok["refresh_token"],
            "expires_at": int(time.time()) + int(tok.get("expires_in", 1800))}


def exchange_code(code: str, redirect_uri: str, client_id: str, client_secret: str, transport=urllib_transport) -> dict:
    form = {"grant_type": "authorization_code", "code": code, "redirect_uri": redirect_uri}
    return _token_call(form, client_id, client_secret, transport)


def refresh(refresh_token: str, client_id: str, client_secret: str, transport=urllib_transport) -> dict:
    """A new access token. Xero rotates the refresh token on every use, so save the one returned."""
    return _token_call({"grant_type": "refresh_token", "refresh_token": refresh_token}, client_id, client_secret, transport)


def load_tokens() -> dict | None:
    """Tokens from XERO_TOKEN_FILE (JSON) if it exists, else a first refresh token from XERO_REFRESH_TOKEN."""
    f = os.environ.get("XERO_TOKEN_FILE")
    if f and Path(f).exists():
        return json.loads(Path(f).read_text("utf-8"))
    rt = os.environ.get("XERO_REFRESH_TOKEN")
    return {"refresh_token": rt} if rt else None


def save_tokens(tokens: dict) -> None:
    """Write tokens to XERO_TOKEN_FILE, owner-only (0600), via a rename so a crash never leaves half a file."""
    f = Path(os.environ["XERO_TOKEN_FILE"])
    fd, tmp = tempfile.mkstemp(dir=f.parent, prefix=f.name + ".", suffix=".part")  # new file, 0600, O_EXCL
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(tokens, fh)
    Path(tmp).replace(f)


def tenants(access_token: str, transport=urllib_transport) -> list:
    status, _, body = transport("GET", CONNECTIONS_URL, {"Authorization": "Bearer " + access_token}, None)
    if status != 200:
        raise XeroError(f"Xero connections returned {status}")
    return [{"tenant_id": c["tenantId"], "name": c.get("tenantName", "")} for c in json.loads(body)]


def fetch(collection: str, tenant_id: str, access_token: str, since: datetime | None = None,
          transport=urllib_transport, page_size: int = 100) -> list:
    """Every page of `collection` changed since `since` (If-Modified-Since), as the raw page dicts."""
    if collection not in COLLECTIONS:
        raise ValueError(f"not a synced collection: {collection!r}")
    headers = {"Authorization": "Bearer " + access_token, "xero-tenant-id": tenant_id, "Accept": "application/json"}
    if since:
        headers["If-Modified-Since"] = since.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")
    pages, page = [], 1
    while True:
        url = f"{API}{collection}?" + urllib.parse.urlencode({"page": page, "pageSize": page_size})
        status, _, body = transport("GET", url, headers, None)
        if status == 304:
            break
        if status != 200:
            raise XeroError(f"Xero {collection} page {page} returned {status}")
        data = json.loads(body)
        pages.append(data)
        count = (data.get("pagination") or {}).get("pageCount")
        if len(data.get(collection, [])) < page_size or (count is not None and page >= count):
            break
        page += 1
    return pages

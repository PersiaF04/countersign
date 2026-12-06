"""`python -m engine xero auth-url | connect --code C | sync --client <dir> [--store <dir>]` (#342). See docs/integrations/xero.md.

A sync fetches what changed since the last one (If-Modified-Since) into snapshot files under
<store>/.xero/<firm>/<client>/xero/ (or the files of <COUNTERSIGN_DB>.xero) and stores them as evidence; unchanged data adds no rows."""
import argparse
import json
import os
from datetime import datetime, timezone

from engine.connectors import xero_client as xc
from engine.connectors.xero_map import merge_pages, parse_xero_bank, parse_xero_documents
from engine.run import load_manifest, xero_store

SNAPSHOTS = (("bank-transactions", ("BankTransactions",), "transaction", parse_xero_bank),
             ("invoices", ("Invoices", "Contacts"), "document", parse_xero_documents))


def _env(name: str) -> str:
    if not os.environ.get(name):
        raise xc.XeroError(f"set {name} (see docs/integrations/xero.md)")
    return os.environ[name]


def sync(client_dir, store_dir, transport=xc.urllib_transport) -> dict:
    m = load_manifest(client_dir)
    # Rows go in <store>/.xero (or <COUNTERSIGN_DB>.xero), apart from the manifest's evidence; `engine run` reads them
    # for a `source: xero` client through xero_map.for_checks (bank lines get a balance, bills payee details, #405).
    store, firm, client = xero_store(store_dir), m["firmId"], m["id"]
    if store is None:  # before the refresh: Xero rotates the token on every use (Devin Review, #451)
        raise ValueError("xero sync needs --store or COUNTERSIGN_DB")
    tenant = (m.get("xero") or {}).get("tenantId") or _env("XERO_TENANT_ID")
    _env("XERO_TOKEN_FILE")  # Xero rotates the refresh token on every use: without a file the next sync fails
    tokens = xc.load_tokens() or {}
    if not tokens.get("refresh_token"):
        raise xc.XeroError("no Xero refresh token: run `python -m engine xero connect` first")
    tokens = xc.refresh(tokens["refresh_token"], _env("XERO_CLIENT_ID"), _env("XERO_CLIENT_SECRET"), transport)
    xc.save_tokens(tokens)
    with store.lock(firm, client):  # creates the client dir owner-only; snapshots hold payee bank details
        state_dir = store._dir(firm, client) / "xero"
        state_dir.mkdir(exist_ok=True)
        if os.name != "nt":
            os.chmod(state_dir, 0o700)
        state_file = state_dir / "sync-state.json"
        state = json.loads(state_file.read_text("utf-8")) if state_file.exists() else {}
        if state.get("tenant_id") != tenant:
            state = {"tenant_id": tenant}  # another organisation: start from scratch
        started, counts = datetime.now(timezone.utc), {}
        for name, collections, kind, parse in SNAPSHOTS:
            f = state_dir / f"{name}.json"
            old = json.loads(f.read_text("utf-8")) if f.exists() and name in state else {}
            since = datetime.fromisoformat(state[name]) if name in state else None
            snap = {c: merge_pages([old] + xc.fetch(c, tenant, tokens["access_token"], since, transport), c,
                                   xc.COLLECTIONS[c]) for c in collections}
            part = f.with_name(f.name + ".part")
            part.write_text(json.dumps(snap, indent=1, sort_keys=True), encoding="utf-8", newline="\n")
            counts[name] = len(parse(part))  # a record we cannot map (another currency) stops here, before the store
            part.replace(f)
            store.put_file(firm, client, f, kind, parse, logical_path=f"xero/{name}.json")
            state[name] = started.isoformat()
        state_file.write_text(json.dumps(state, indent=1), encoding="utf-8")
    return counts


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(prog="python -m engine xero")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("auth-url", help="print the Xero consent URL to open in a browser")
    c = sub.add_parser("connect", help="swap the ?code= from the redirect for tokens; list the organisations")
    c.add_argument("--code", required=True)
    s = sub.add_parser("sync", help="pull changed bank transactions, bills and invoices into the evidence store")
    s.add_argument("--client", required=True)
    s.add_argument("--store", help="file store folder (default: $COUNTERSIGN_DB)")
    a = ap.parse_args(argv)
    if a.cmd == "auth-url":
        print(xc.auth_url(_env("XERO_CLIENT_ID"), _env("XERO_REDIRECT_URI"), os.urandom(8).hex(),
                          os.environ.get("XERO_SCOPES") or xc.SCOPES))
    elif a.cmd == "connect":
        _env("XERO_TOKEN_FILE")
        tokens = xc.exchange_code(a.code, _env("XERO_REDIRECT_URI"), _env("XERO_CLIENT_ID"), _env("XERO_CLIENT_SECRET"))
        xc.save_tokens(tokens)
        for t in xc.tenants(tokens["access_token"]):
            print(f"{t['tenant_id']}  {t['name']}")
    else:
        for name, n in sync(a.client, a.store).items():
            print(f"{name}: {n} rows")

# Xero (read-only)

`engine/connectors/` pulls bank transactions, bills (ACCPAY), sales invoices (ACCREC) and contacts from one Xero
organisation into the evidence store. It only reads. Until an app is registered it runs on the synthetic fixtures in
`engine/tests/fixtures/xero/`; nothing below is live yet.

## Switch it on

1. Sign in at <https://developer.xero.com/app/manage> and choose **New app** → **Web app**.
   - Company or application URL: the Countersign site.
   - Redirect URI: `http://localhost:8765/callback` (any URI works; it must match `XERO_REDIRECT_URI` exactly).
2. Open the app's **Configuration** page, generate a client secret and copy the client id and secret.
3. Set these environment variables on the machine that runs the engine (never commit them):

   | Variable | Value |
   |---|---|
   | `XERO_CLIENT_ID` | the app's client id |
   | `XERO_CLIENT_SECRET` | the app's client secret |
   | `XERO_REDIRECT_URI` | the redirect URI from step 1 |
   | `XERO_TOKEN_FILE` | path of the token file, e.g. `~/.countersign/xero-tokens.json`, on an encrypted disk (BitLocker, FileVault or LUKS) |
   | `XERO_TENANT_ID` | the organisation id from step 5, unless the client manifest sets `"xero": {"tenantId": "..."}` |
   | `XERO_REFRESH_TOKEN` | optional: seeds the first sync when there is no token file yet |

4. Run `python -m engine xero auth-url`, open the URL, sign in to Xero and allow access. The scopes asked for are
   `accounting.transactions.read accounting.contacts.read offline_access`. Xero redirects to the redirect URI with
   `?code=...&state=...`; nothing needs to listen there, copy `code` from the browser's address bar (check `state`
   matches the URL you opened).
5. Within five minutes run `python -m engine xero connect --code <code>`. It saves the tokens to `XERO_TOKEN_FILE`
   and prints each connected organisation's tenant id and name. Put the right one in `XERO_TENANT_ID` or the manifest.
6. Sync: `python -m engine xero sync --client samples/<firm>/clients/<id> --store <store dir>`.

## What a sync does

- Refreshes the access token (30 minutes) and saves the rotated refresh token; a refresh token unused for 60 days
  expires, so connect again after that. The token file is written owner-only; the engine does not encrypt it itself,
  which is why it must sit on an encrypted disk. Tokens are never printed or put in an error message.
- Fetches `BankTransactions`, `Invoices` and `Contacts` page by page with the `xero-tenant-id` header, and after the
  first sync only what changed (`If-Modified-Since` the last sync).
- Merges the changes into `<store>/<firm>/<client>/xero/bank-transactions.json` and `invoices.json` and stores them as
  evidence. Each row's source is `{system: "xero", id, url, updated}`, with a link into Xero. Unchanged data adds no rows.
- Stops with an error on a record in a currency other than GBP, rather than mixing currencies.

To disconnect, remove the app's connection in Xero (Settings → Connected apps) and delete the token file.

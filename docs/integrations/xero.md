# Xero (read-only)

`engine/connectors/` reads bank transactions, bills, sales invoices and contacts from one Xero organisation into the
evidence store. Until an app is registered it runs only on the synthetic fixtures in `engine/tests/fixtures/xero/`.

## Switch it on

1. Sign in at <https://developer.xero.com/app/manage>, choose **New app** → **Web app** (company URL: the Countersign site).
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
   | `XERO_SCOPES` | optional: only for an app created before 2 March 2026 that still uses broad scopes, set `accounting.transactions.read accounting.contacts.read offline_access` |

4. Run `python -m engine xero auth-url`, open the URL, sign in to Xero and allow access. The read-only scopes asked
   for are `accounting.banktransactions.read accounting.invoices.read accounting.contacts.read offline_access`
   (Xero's granular scopes, which apps created from 2 March 2026 must use). Xero redirects to the redirect URI with
   `?code=...&state=...`; nothing needs to listen there: copy `code` from the address bar (`state` must match).
5. Within five minutes run `python -m engine xero connect --code <code>`. It saves the tokens to `XERO_TOKEN_FILE`
   and prints each connected organisation's tenant id and name. Put the right one in `XERO_TENANT_ID` or the manifest.
6. Sync: `python -m engine xero sync --client samples/<firm>/clients/<id> --store <store dir>`.
   With `COUNTERSIGN_DB` set, leave out `--store`: the rows go in `<COUNTERSIGN_DB>.xero`, a SQLite file beside
   the database, and `engine run` and `engine watch` read them there with no `--store` either (#429). Receipt
   intake matches a Xero client's receipts against these bank lines too. Give `COUNTERSIGN_DB` as an absolute
   path: the web server and the engine commands resolve a relative one from different folders.

## What a sync does

- Refreshes the access token (30 minutes) and saves the rotated refresh token; a refresh token unused for 60 days
  expires, so connect again after that. The token file is written owner-only; the engine does not encrypt it itself,
  which is why it must sit on an encrypted disk. Tokens are never printed or put in an error message.
- Fetches `BankTransactions`, `Invoices` and `Contacts` page by page; after the first sync only what changed.
- Merges the changes into `<store>/.xero/<firm>/<client>/xero/bank-transactions.json` and `invoices.json` (an
  owner-only folder) and stores them as evidence in a store of their own under `<store>/.xero`. Each row's source is
  `{system: "xero", id, url, updated}`, with a link into Xero. Unchanged data adds no rows.
- `python -m engine run --store <same store dir>`, and the nightly `python -m engine watch --store <same store dir>`
  (#429), read these rows when the client manifest says `"source": "xero"` (#405). They feed the same checks as CSV and PDF evidence: bank lines get a running balance from
  `"xero": {"openingBalancePence": <balance before the first synced line>}` (the cash forecast needs it), sales
  invoices (ACCREC) count as turnover, bills (ACCPAY) never do, and a bill's supplier bank details are the payee's
  details on file for `bank_change`. Bank details Xero holds only as raw text (an IBAN) are not compared yet.
- Stops with an error on a record in a currency other than GBP, rather than mixing currencies.

To disconnect, remove the app's connection in Xero (Settings → Connected apps) and delete the token file.

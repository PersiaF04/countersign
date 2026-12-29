# API contracts

Shapes for `/api/*` routes that other lanes build against. Types live in `web/lib`; the engine side is `engine/CONTRACT.md`.

## `POST /api/intake` (#330)

One door for every channel's files: the Telegram and WhatsApp flows (n8n), the web upload screen and forwarded email.
The route stores the file in the EvidenceStore (`COUNTERSIGN_DB` set: SQLite, else the file adapter) and asks the
engine's intake (`engine/intake.py`, `engine/email_intake.py`) where it belongs. **Whatever comes back is a proposal**:
nothing is approved or sent until a reviewer acts on it (`/api/decisions`). Types: `web/lib/intake.ts`.

### Request

`multipart/form-data`:

| Field | Required | Value |
|---|---|---|
| `file` | yes | the bytes, at most 10 MB |
| `channel` | yes | `telegram` \| `whatsapp` \| `upload` \| `email` |
| `client` | no | a client id of the firm; left out, the item goes unrouted to `_inbox` for the reviewer. An `.eml` is routed by the engine (plus-address, then sender) and `client` is ignored |
| `sender` | yes | who sent it on that channel: phone number, Telegram user, email address or the signed-in user |
| `received_at` | yes | ISO 8601 time the channel received it |
| `read` | no | the checked read of a receipt as JSON, `{"amount_pence", "date": "YYYY-MM-DD" \| null, "supplier", "replayed"?}` (from `/api/receipt-read` plus the supplier). Only a good, unreplayed read can match a bank line |

- **Types:** an allow-list by extension, checked against the file's first bytes: `jpg`/`jpeg`, `png`, `heic`, `pdf`, `eml`, `csv`. Anything else is 415.
- **Filename:** only the last path segment is kept, characters outside `[A-Za-z0-9._-]` become `_`, leading dots are dropped and only the last 80 characters are kept (so the extension survives). The stored original is named by its SHA-256, never by the uploaded name, so `../../x` can't leave the store.
- **Idempotent by content hash:** the same bytes for the same firm and client return the same `id` with `duplicate: true`, and nothing is stored twice.
- **Auth:** off unless `COUNTERSIGN_AUTH=1` (`docs/auth.md`). With it on, any signed-in role with `upload` (owner, reviewer, preparer) may post, and `firmId` comes from the session, never the request.

### Response `200`

```json
{"id": "f-3b0c44298fc1c149",
 "stored": {"hash": "<sha256 hex>", "path": "<firmId>/<client>/<sha256><ext>"},
 "duplicate": false,
 "proposal": {"client": "larkhall", "kind": "document",
              "match": {"bank_line": {"date": "2026-10-03", "pence": 4799, "payee": "LONDON DIRECT ONLINE", "source": {...}},
                        "confidence": "high", "reason": "Same amount to the penny ..."}},
 "needs_review": true}
```

- `stored.path` is the original's logical place in the store (`<ext>` from the allow-list, `.bin` for `eml`), not a server path.
- `proposal.client` is `_inbox` when nothing routed the item. `proposal.kind` is the stored row's kind: `document` (a good read), `file` (stored, unread), `message` (an email), or the kind a manifest import gave the same bytes first (e.g. `transaction`), which intake never rewrites.
- `proposal.match` is there only when the engine pairs the read with an open outgoing bank line of that client; `confidence` is `high` (dated within 3 days) or `medium` (undated receipt).
- `proposal` is `null` when the engine proposes nothing (reserved: today every stored item gets at least a client).
- `needs_review` is always `true`.

### Errors

`{"error": string}` with 400 (missing or bad field, unknown client), 401 (auth on, no session), 403 (role can't upload), 411 (no Content-Length),
413 (over 10 MB), 415 (type not allowed) or 503 (the engine could not run, e.g. a static deploy without Python).

### Running it

The route runs `python -m engine.intake_cli` from the repo root, so it needs Python next to Node (static deploys answer 503);
`COUNTERSIGN_PYTHON` names it (default `python3`, `py` on Windows). The store is `COUNTERSIGN_DB` (originals under
`COUNTERSIGN_FILES`, else `<db>.files/`, the folder `engine run` uses; a relative one is read from the repo root), else the file store at
`COUNTERSIGN_EVIDENCE_DIR` (default `web/.data/evidence`). Firm and clients: `COUNTERSIGN_FIRM`, else the sample firm.

## `POST /api/inbound-email/<token>` (#227)

The firm's inbound address. Any provider that can forward the raw message (Cloudflare Email Workers, Postmark,
Mailgun or SendGrid inbound parse, an n8n IMAP trigger) posts each email here; the route stores it as a `.eml` through
the same engine intake as `/api/intake` (channel `email`), which routes it by plus-address or sender, holds bank-change
messages and stores attachments unread. Anything unrouted goes to `_inbox` for the reviewer. Nothing is approved here.

- **Token:** `<token>` must equal `COUNTERSIGN_INBOUND_EMAIL_TOKEN` (at least 16 characters; generate 32 random bytes,
  e.g. `openssl rand -hex 32`). It is compared in constant time. A wrong token, or none configured, gets 404.
  The token stands in for sign-in, so this route is open even with `COUNTERSIGN_AUTH=1`; keep the URL secret.
- **Body:** the raw RFC 822 message as `Content-Type: message/rfc822`, or `multipart/form-data` with the message in
  a field named `email`. Other types get 415.
- **Where it goes:** the firm is the deploy's (`COUNTERSIGN_FIRM`, else the sample firm) and the store is the one
  `/api/intake` uses (`COUNTERSIGN_DB`, else `COUNTERSIGN_EVIDENCE_DIR`). Nothing in the message chooses a path.
- **Response:** the `/api/intake` response (`proposal.kind` is `message`). The same message twice (same bytes, or a redelivery with the same Message-ID) is `duplicate: true` and points at the first stored copy. Routing reads the message headers (To, Cc, Delivered-To, X-Original-To) first.
- **Envelope recipient (#567):** a message Bcc'd to `<firm>+<client>@` carries that address only in the SMTP
  envelope. Pass it as the request header `X-Envelope-To` or `X-Original-To`, the query parameter `?to=`, or a multipart
  field `envelope[to]`, `envelope` (only the `to` of SendGrid's JSON, never its sender), `recipient` (Mailgun) or `to`; a repeated field or `?to=` keeps every value. It is read only when no message
  header carries a plus-address, and only a `<firm>+<known client>@` address routes (two different ones stay in
  `_inbox`); only the firm's own `<firm>+…@` addresses are passed, and none if there are more than 20. The stored bytes are unchanged, and the store path is still the
  firm's and client's id, never text from the request.
- **Errors:** `{"error"}` with 400 (not an email, or no `email` field), 404 (token), 413 (over 10 MB; the body is
  read at most 10 MB plus 64 KB, chunked or not), 415 (content type) or 503 (the engine could not run).

## `POST /api/payment-runs` (#461)

Checks a payment run before it goes to the bank, from the browser: the same check as `python -m engine payments`
(`engine/payment_run.py`), on an uploaded file, for one client of the firm. Nothing is stored and nothing is sent: the
answer is the check, and the person takes the held lines out of the bank upload. Types: `web/lib/paymentRuns.ts`.

### Request

`multipart/form-data`:

| Field | Required | Value |
|---|---|---|
| `file` | yes | the run, at most 5 MB: a `.csv` (`payee, sort_code, account, iban, amount, reference, invoice`, amount in pounds) or a synthetic BACS Standard 18-style `.txt` (subset in `engine/payment_run.py`) |
| `client` | yes | a client id of the firm (`<firm>/clients/<client>/client.json`) |
| `date` | no | `YYYY-MM-DD`, the pay date the run is checked for: payee history counts up to it and the duplicate window is the 30 days before it. Default: the server's today |

- **Types:** `.csv` or `.txt` by extension, and the bytes must be text (no NUL byte; a `.txt` must be ASCII). Anything else is 415.
- **Filename:** sanitised as for `/api/intake`; the engine reads a temp copy under that name, deleted after the check.
- **Auth:** off unless `COUNTERSIGN_AUTH=1`. Off, the route checks against the sample firm only (`samples/keane-keith`),
  whatever `COUNTERSIGN_FIRM` says, since the open deploy is the public demo. On, any signed-in role with `upload`
  (owner, reviewer, preparer) may run it; `firmId` comes from the session and must be the loaded firm's
  (`COUNTERSIGN_FIRM`, else the sample firm), otherwise 404.
- **Audit:** with auth on, each check writes a row `payment_run_checked`, target `client:<client>`, detail
  `<n> lines: <p> pass, <h> hold, <c> check`. Counts only: no payees, accounts or amounts.

### Response `200`

The `payment_run.json` shape (`engine/CONTRACT.md`, `schemaVersion: 1`) plus `heldCsv`, the held lines as
`payment_run_held.csv` inline (just the header row when nothing is held):

```json
{"schemaVersion": 1, "client": "larkhall", "name": "Larkhall Coffee Roasters", "date": "2026-12-07",
 "run": {"file": "2026-12-07.csv", "format": "csv", "lines": 4, "pence": 547000, "display": "£5,470.00"},
 "summary": {"pass": 3, "hold": 1, "check": 0, "held_pence": 432400, "held_display": "£4,324.00"},
 "lines": [{"n": 1, "payee": "Bluebell Coffee Imports", "status": "hold", "reasons": [...], ...}],
 "heldCsv": "line,payee,account,amount,reference,invoice,reasons\n2,Bluebell Coffee Imports,...\n"}
```

- `run.file` and the run lines' `source.file` are the sanitised upload name (`root: "firm"`, no folder). The upload is
  not kept, so those sources have no link; their `excerpt` is the line as uploaded.
- For a `source: xero` client, a reason's sources can also be Xero records, `{"system": "xero", "id", "url",
  "updated", "row": "<record id>", "excerpt"}`, with no `file`: show the `url` (`isXeroSource` in `web/lib/paymentRuns.ts`).

### Errors

`{"error": string}` with 400 (missing `file` or `client`, bad `date`, or a run file the engine can't read: the
reason names the row or line where the engine gives one; a run with no payment lines, so it never reads as all pass), 401 (auth on, no session), 403 (role can't upload), 404 (unknown client, or another
firm's session), 411 (no Content-Length), 413 (over 5 MB), 415 (not `.csv` or text `.txt`) or 503 (Python is not
available on this deploy, or the engine could not run).

### Running it

The route runs `python -m engine payments --client <firm>/clients/<client> --run <temp file> --out <temp dir>
[--today <date>]` from the repo root and reads `payment_run.json` and `payment_run_held.csv` back. Python as for
`/api/intake` (`COUNTERSIGN_PYTHON`). A `source: xero` client also needs its synced store: `--store
COUNTERSIGN_EVIDENCE_DIR`.

## `POST /api/uploads/inspect` (#457)

Reads the header of a bank CSV and says which saved column mapping (bank profile) fits it, for the column-mapping
screen. Nothing is stored. Types: `web/lib/bankProfiles.ts`.

- **Request:** multipart/form-data with `file` (a `.csv`, at most 10 MB; `Content-Length` required).
- **Auth:** `guard(req, "upload")`: owner, reviewer or preparer when `COUNTERSIGN_AUTH=1`; `firmId` from the session.
- **Profiles searched:** the built-in ones (`engine/bank_profiles/*.json`) and the caller's firm's saved ones, never
  another firm's. The most specific `match` wins, as `engine/bank_profiles.py` `detect_file()`.

### Response `200`

Either a fit, which is also parsed so a mapping that detects but can't read the rows is caught here:

```json
{"profile": {"id": "paid-out-paid-in", "match": ["Date", "..."], "...": "..."}, "origin": "builtin", "rows": 42}
```

or the engine's unknown-layout shape (`UnknownLayout.to_json()`):

```json
{"unknown": true, "headers": ["Posted", "Narrative", "Value"], "sample_rows": [["03/10/2026", "LONDON DIRECT", "-47.99"]]}
```

`origin` is `builtin` or `firm`. `headers` is the first non-blank line's cells; `sample_rows` the next (up to 5) lines.

### Errors

`{"error": string}` with 400 (no file, or a fitting profile that can't parse a row: the reason names the line),
401, 403, 411, 413 (over 10 MB), 415 (not a CSV) or 503 (the engine could not run).

## `POST /api/bank-profiles` (#457)

Saves a reviewer's column mapping as a profile of the caller's firm, so the same layout parses on the next upload.

- **Request:** `{"profile": BankProfile}` (JSON).
- **Auth:** `guard(req, "countersign")`: owner or reviewer only. Each save writes an audit row `bank_profile_saved`,
  target the profile `id`. With sign-in off it answers 404: nobody is known, so nobody may change the firm's mappings.
- **Validation** (engine `validate_profile()`, the profile schema in `engine/bank_profiles.py`): `id` matches
  `^[a-z0-9][a-z0-9-]{0,63}$` and is not a built-in id; `match` is 1 to 40 distinct non-blank header names with no spaces at either end; every
  column the profile names (`date.column`, `amount.column` or `amount.debit` + `amount.credit`, `description`, and
  `type`/`balance` when given) is in `match`; `date.format` is a `strptime` format that has a day, month and year and reads back a date it writes;
  `skip_rows` is 0 to 20; `encoding` is `utf-8` or `cp1252`; `decimal` is `.` or `,`; `footers` is at most 10 labels.
  Unknown keys are refused.
- **Storage:** one JSON file per profile at `<COUNTERSIGN_PROFILES_DIR>/<firmId>/<id>.json` (default
  `web/.data/bank_profiles`). Saving an id the firm already has replaces it (a corrected mapping).

### Response `201`

`{"profile": BankProfile, "origin": "firm"}`, the profile as stored.

### Errors

`{"error": string}` with 400 (bad JSON or a failed validation; the reason names the field), 401, 403 (a preparer),
409 (the id is a built-in profile's) or 503 (the engine could not run).

Both routes run `python -m engine.bank_profiles_cli` from the repo root, as `/api/intake` runs its engine.

## `GET /api/clients/:client/:file` (#496)

One client's engine output, read from disk on every request, so an engine rerun shows without a rebuild. Pages fetch
it here, not from `/data/<client>/…`: with auth on, a firm's output never sits under `web/public`. Types:
`web/lib/clientData.ts` (`clientDataUrl(client, file)`). Not under `/api/cases/`, whose `:id` is a case id.

| `:file` | Engine file under `<out>/<client>/` | `200` body |
|---|---|---|
| `catches` | `catches.json` | `EngineCatch[]` (`web/lib/catches.ts`), in engine rank order |
| `payment-run` | `payment_run.json` (+ `payment_run_held.csv`) | `PaymentRunResponse` (`web/lib/paymentRuns.ts`): the file plus `heldCsv` inline, `""` when no CSV was written |
| `tax-pot` | `tax_pot.json` | the file as written (`engine/CONTRACT.md`) |

- **Auth:** `guard(req)`: any signed-in role (owner, reviewer, preparer, the n8n service token). Off, the open demo.
- **Firm scope:** the session's `firmId` must be the loaded firm's (`COUNTERSIGN_FIRM`, else the sample firm), and
  `:client` a client of that firm (`<firm>/clients/<client>/client.json`, id `^[A-Za-z0-9_-]{1,64}$`). Otherwise 404,
  the same answer as a client with no such file, so another firm learns nothing.
- **Where it reads (`<out>`):** auth off, always `web/public/data` (the sample firm's committed output, whatever the
  env says). Auth on, `COUNTERSIGN_OUT` (absolute, or relative to `web/`), the `--out` folder the engine writes to;
  unset, `web/public/data` only while the loaded firm is the sample firm. A real firm with no `COUNTERSIGN_OUT`, or a
  `COUNTERSIGN_OUT` inside `web/public`, is 503: the route never serves a firm's output from the public folder.
- **Caching:** `Cache-Control: no-store`.

### Errors

`{"error": string}` with 401 (auth on, no session), 404 (unknown `:file`, unknown client, another firm's session, or
the engine has not written that file for the client) or 503 (output folder not configured, or inside `web/public`).

## `POST /api/client-reply` (#400, #448)

A client answers the firm's question with its signed link (`Authorization: Bearer <token>`, body `{ note, item? }`);
the full contract is in `docs/auth.md` "Client links". By default a link answers as often as the client likes until it
expires. With `COUNTERSIGN_CLIENT_LINK_SINGLE_USE=1` it answers once (`web/lib/clientLinkUse.ts`).

### Errors

`{"error": string}` with 400 (no note), 401 (missing, tampered or expired link), 403 (another case's `item`), 404
(case not this firm's or client's), 410 (single-use on, and this link has already answered) or 503 (single-use on,
the used-link store can't be reached, or neither `COUNTERSIGN_DB` nor KV is set in production; nothing is logged).

## Live sending (#580)

Names and reasons: `web/lib/liveMode.ts`. Full contract: `engine/CONTRACT.md` "Live sending".

- **`execution_id`:** the `countersigned` webhook's answer may carry n8n's execution id. Reviewers see it only when it
  matches `EXECUTION_ID` (`^[\w-]{1,40}$`), e.g. "Sent by Telegram to the team's test chat · n8n execution 42".
- **`GET /api/delivery-status` signed out:** with auth on and no session, `200` with `SIGNED_OUT_STATUS`,
  `{"channel": null, "ready": false, "reason": "Sign in as a reviewer to send"}`.
- **`GET /api/live-preflight`** (`PREFLIGHT_ROUTE`): owner or reviewer only; `200` body `PreflightReport`,
  `{"ok": bool, "checks": [{"id", "ok", "detail"}]}`, one check per `PREFLIGHT_IDS` entry. Each `detail` wording
  lives in `PREFLIGHT_DETAIL` (`ok` and `fail` per id, plain words with no URL, secret or chat id).
- **Test-only mode:** with `COUNTERSIGN_TEST_ONLY=1`, a send to any chat other than `COUNTERSIGN_TEST_CHAT_ID` is
  refused with `TEST_ONLY_REASON`, "Not sent: test-only mode sends to the team's test chat only".

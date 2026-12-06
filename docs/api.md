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
`COUNTERSIGN_PYTHON` names it (default `python3`, `py` on Windows). The store is `COUNTERSIGN_DB`, else the file store at
`COUNTERSIGN_EVIDENCE_DIR` (default `web/.data/evidence`). Firm and clients: `COUNTERSIGN_FIRM`, else the sample firm.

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
reason names the row or line), 401 (auth on, no session), 403 (role can't upload), 404 (unknown client, or another
firm's session), 411 (no Content-Length), 413 (over 5 MB), 415 (not `.csv` or text `.txt`) or 503 (Python is not
available on this deploy, or the engine could not run).

### Running it

The route runs `python -m engine payments --client <firm>/clients/<client> --run <temp file> --out <temp dir>
[--today <date>]` from the repo root and reads `payment_run.json` and `payment_run_held.csv` back. Python as for
`/api/intake` (`COUNTERSIGN_PYTHON`). A `source: xero` client also needs its synced store: `--store
COUNTERSIGN_EVIDENCE_DIR`.

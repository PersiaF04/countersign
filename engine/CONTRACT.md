# Engine → web contract

The Python engine (`python -m engine.build`) reads the pack (`samples/keane-keith/pack/`, or `$COUNTERSIGN_PACK`; see `engine/paths.py`) and writes JSON to `web/public/data/`. The web app reads only these files (and calls `/api/*`). All money is in **pence (integers)** plus a display string; all dates ISO `YYYY-MM-DD`.

Every figure is a `Figure`:
```json
{"id": "cash.low.with_deal", "label": "Lowest balance with the deal", "pence": -1234500, "display": "-£12,345.00",
 "sources": [{"file": "clients/larkhall/bank/2026-11.csv", "row": 17, "excerpt": "09/11/2026,FPI,...,2217.20"}],
 "how": "min over daily running balance, Jan–Jun 2027 forecast"}
```
`sources[].file` is relative to the pack; use `row` (CSV, header = row 1), `page`+`line` (PDF), `message_id`/`line` (email/chat), `cell` (xlsx, e.g. `Sales!H28`).
A source built from a pack other than the bundled sample (`COUNTERSIGN_PACK` or `run(root=...)`) also carries `"pack": "<folder>-<hash8>"` (`engine.paths.tag_sources`); no `pack` means the sample pack `keane-keith`. The web links only sample-pack sources to GitHub and shows others as text (#297).

## `samples/<firm>/firm.json` (firm config)
`{"schemaVersion": 1, "id", "name", "reviewers": [{"id", "name", "role": "reviewer|preparer"}], "signOff", "timezone", "channels": ["whatsapp"|"telegram"|"email"], "telegramBot"?, "clientChannels"?: {"<client id>": "telegram"|"whatsapp"|"email"}, "sample"?, "email"?}`, read by `engine/firm.py` and `web/lib/firm.ts`. A new firm may leave `reviewers`, `channels` and `signOff` out; the web shows empty states. A client left out of `clientChannels` has no delivery channel, so nothing is sent to it.
Optional `"email": {"inbound": {"address", "status": "connected|failing", "provider"?, "checkedAt"? (ISO), "error"?} | null, "sending": {...same} | null}` is null on both sides until inbound (#227) and sending (#228) exist; settings shows "Not connected".

## `cases/index.json` (case manifest)
`{"schemaVersion": 1, "cases": [{"id", "firmId", "file", "kind"}]}` lists every case file (`file` relative to `cases/`). The web app reads cases only through `CaseStore` (`web/lib/caseStore.ts`), filtered by `firmId`, and rejects any other `schemaVersion`. After editing it, run `node web/scripts/case-manifest.mjs` to regenerate `web/lib/caseManifest.ts`.

## `clients/<id>/client.json` (client manifest)
`{"schemaVersion": 1, "id", "firmId", "name", "evidence": [{"kind", "path", "parser"}], "checks": [{"check", "params"}], "emails": [...]}`. `emails` is optional: the client's own and its suppliers' addresses (`ann@example.com`) or whole domains (`@supplier.example`). Inbound email (`engine/email_intake.py`) routes a message by the firm's plus-address `<firm-id>+<client-id>@…` first, then by the original sender against `emails`; anything else goes unrouted to the reviewer's inbox (client `_inbox`), never guessed. Each email is a `message` evidence row (`message_id`, `from`, `original_from`, `subject`, `route`, `attachments`, `flags`, e.g. `["bank_change"]`) and each attachment goes through receipt intake with channel `email`. A `verification` evidence file (parser `cis_verifications`) is a CIS subcontractor's dated HMRC history, a CSV `date,status,verification_number` with status `gross`, `net20` or `net30`; the `cis_verification` check judges each payment at the status in force on its bank date and cites the records as sources (#437).

## `<client>/catches.json` (ranked catches)
`python -m engine run --client samples/<firm>/clients/<id> --out web/public/data --today YYYY-MM-DD` writes it (commit only `catches.json`; the per-check files stay local). A list of every check's catches in `engine/catches/rank.py` order: `[{"id", "kind"?, "severity": "red|amber", "title", "detail", "action", "pence", "deadline": ISO|null, "rule": {"name", "url"}|null, "sources": [{"file_id", "row", "excerpt"}]}]`; a source the manifest gives in a check's params (a PDF the engine cannot parse) keeps its pack path, `{"file", "page"|"line"|"cell", "excerpt"}`; `[]` when no check caught anything. `sources[].file_id` is the evidence store's id, not a `data/pack/` path, so the web takes source links from the case alert with the same `id` (or `kind`). The desk's "Spotted, not asked" and the client page use it for clients that have one, plus case alerts no engine check covers; other clients use their case alerts. `engine/tests/test_run_clients.py` checks the committed files match the engine (`--today 2026-12-06`).

## `<client>/payment_run.json` (payment-run check, #341)
`python -m engine payments --client samples/<firm>/clients/<id> --run <file> --out web/public/data [--today YYYY-MM-DD]` checks a payment run before it goes to the bank (`engine/payment_run.py`; the run is a `.csv` with columns `payee, sort_code, account, iban, amount, reference, invoice`, or a synthetic BACS Standard 18-style file, subset in the module docstring). It writes `payment_run.json` and `payment_run_held.csv` (`line, payee, account, amount, reference, invoice, reasons`: the held lines, to take out of the bank upload; `line` is the row or line in the run file, and text cells starting `=`, `+`, `-` or `@` get a leading `'`). Fixture: `web/public/data/larkhall/payment_run.json` (`--today 2026-12-07`, run `clients/larkhall/payment-runs/2026-12-07.csv`), checked by `engine/tests/test_payment_run_contract.py`.
```json
{"schemaVersion": 1, "client": "larkhall", "name": "...", "date": "2026-12-07",
 "run": {"file": "clients/larkhall/payment-runs/2026-12-07.csv", "format": "csv|bacs_std18", "lines": 4, "pence": 547000, "display": "£5,470.00"},
 "summary": {"pass": 3, "hold": 1, "check": 0, "held_pence": 432400, "held_display": "£4,324.00"},
 "lines": [{"n": 1, "payee": "Bluebell Coffee Imports", "account": "12-39-99 99887766" | "<IBAN>", "pence": 432400, "display": "£4,324.00",
   "reference": "BCI-5549", "invoice": "BCI-5549"|null, "source": {"file", "row"|"line", "excerpt", "root": "firm"},
   "status": "pass|hold|check", "reasons": [{"code", "text", "sources": [...]}]}]}
```
`status`: `hold` (`bank_details_differ`: the account is not one on the payee's bills; `bank_change_request`: a bank_change catch names the payee or invoice) beats `check` (`first_time_payee`, `no_details_on_file`, `amount_unusual`: over 3x the median past payment, `duplicate`: same payee, amount and reference earlier in the run or paid in the 30 days to `date`) beats `pass` (one `matches_history` reason citing the bill and the last payment). Every line has at least one reason and every reason at least one source. Sources with `"root": "firm"` (the run file) are relative to the firm folder (`samples/keane-keith/`), not the pack; all others are pack-relative as above.

## `deal.json` (Tab 1)
```json
{
  "client": "larkhall",
  "trigger": {"chat_line": "...can I take it??", "source": {...}, "email": {"file": "this-week/larkhall/email/2026-12-01_1830_fwd_steamline_supply.eml"}},
  "inbox": {"imported": [{"file": "...", "kind": "bank_csv|ubl_invoice|email|whatsapp_chat|transcript", "records": 72, "source": {...}}], "duplicates": [{"file": "...", "reason": "already imported: <first path>"}], "needs_person": [{"file": "...", "reason": "..."}]},
  "offer": {"kg_per_month": 1400, "start": "2027-01-11", "payment_days": 60, "months": 12, "price_fixed": true, "reply_by": "2026-12-11", "checks": [{"field": "kg_per_month", "ok": true, "evidence": "..."}]},
  "alerts": [{"id": "phish.bluebell", "severity": "red", "title": "...", "detail": "...", "amount": Figure, "action": "Phone Bluebell on their known number", "rule": {"name": "...", "url": "..."}, "sources": [...]}],
  "verdict": {"answer": "yes_only_if", "conditions": ["..."], "figures": [Figure]},
  "series": {"dates": ["2026-09-01", ...], "without_deal": [pence...], "with_deal": [pence...], "low_point": {"date": "...", "pence": 0, "series": "with_deal"}},
  "figures": [Figure],
  "scenarios": [{"payment_days": 30, "roast_loss": 0.15, "low_pence": 0, "low_date": "...", "extra_cash_pence": 0, "series": [pence...]}],
  "assumptions": [{"id": "roast_loss", "label": "Roast weight loss", "value": 0.15, "editable": true, "known": false, "note": "Not in the records"}],
  "cant_tell": ["..."],
  "question_for_maya": {"text": "...", "why": "..."},
  "flags": [{"id": "price.expiry", "title": "...", "detail": "...", "rule": {...}, "sources": [...]}]
}
```
`scenarios[].series` is that scenario's daily balance on `series.dates`; its minimum is `low_pence` on `low_date`.

## `receipts.json` (Tab 2, add-on)
```json
{"client": "larkhall", "name": "Larkhall Coffee Roasters", "contact": "Maya Fernandes",
 "trigger": {"chat_line": "<query email subject>", "when": "2026-11-27T14:15:00", "source": {"file": "...", "message_id": "..."}},
 "items": [{"id": "q2", "supplier": "LONDON DIRECT ONLINE", "date": "2026-10-03", "channel": "bank|card", "amount": Figure,
  "status": "ready|missing|explained|approved", "receipt": {"file": "...", "read": {...}} , "asked": {"who": "<preparer name, firm.json>", "when": "2026-11-27", "channel": "email"}}],
 "checks": {"receipt_attached": [x, y], "amount_match": [x, y], "date_match": [x, y]}}
```
Each item also carries `intake`, where it is in the chase: `{"asked": {"who", "when", "channel", "source"}, "received": {"via": "whatsapp|email|folder", "when": "YYYY-MM-DD"|null, "source": {...}}|null, "matched": bool, "approved": bool}`. `received.when` is the arrival date, null when unknown (a PDF found in the folder). `matched` means the receipt's amount equals the statement line to the penny; `approved` is the engine's view only (reviewer approvals go through `/api/decisions`).

`receipts.json` names its intake replay in `intake` (file next to it). `intake-<client>.json` (`python -m engine.intake_replay`) is a recorded run of `engine/intake.py` `match_pending` on the client's WhatsApp receipts, not the live store: `{"replayed": true, "client", "proposals": [{"match_id", "status": "awaiting_reviewer", "line": {"date", "pence", "payee", "source"}, "document": {"supplier", "pence", "date", "channel", "filename", "file_id", "file" (data/pack path of the original), "source", "excerpt"}, "confidence": "high|medium", "reason"}], "missing": [line...]}`. `confidence` is `medium` when the receipt is undated (amount and supplier only). The reviewer's Approve/Reject goes to `/api/decisions` as `receipt:<match_id>`.

`receipts-<client>.json` is the same shape for any other client with a receipts chase (first: `receipts-jordan-lee.json`, from the reviewer's query email and the attachments that came back). Extra fields there: `items[].foreign` `{"currency": "USD", "amount": <cents>, "display": "$32.00"}` when the statement line is not in pounds (then `amount` is converted at HMRC's monthly rate, rate row in its sources), `items[].receipt.read.currency` (`USD|GBP`; `read.pence` is in that currency's minor unit), `items[].receipt.read.source.attachment` (file name inside the email); only payments on or before the ask are items, and `received_unmatched: [{"name", "source", "why": "already on file|no payment in scope"}]` for receipts that came back but match no queried payment.
## Delivery status (`GET /api/delivery-status?client=<id>`)
`{"channel": "telegram"|"whatsapp"|"email"|null, "ready": bool, "reason": "<plain words for the UI>"}` (#276). `ready` is true only when the client has a channel in `firm.json` `clientChannels` that the firm offers (`channels`) and the delivery workflow sends on (today Telegram only, `n8n/countersigned-to-client.json`), `N8N_DELIVERY_WEBHOOK` (the `countersigned` webhook that sends the reply; not `N8N_DECISION_WEBHOOK`, which only logs the decision) is set, and n8n answers `GET <webhook origin>/healthz` within 1.5s (result cached 60s). With `COUNTERSIGN_AUTH` off it is never `ready` (reason "Sending needs a signed-in reviewer, and sign-in is off here"), since `/api/decisions` sends only for a signed-in reviewer (#443). Otherwise `reason` says why, e.g. "Sending isn't set up for Helen yet: no channel" or "The delivery service isn't reachable". `/api/decisions` sends approved text through that webhook (see Decisions). The response never carries a URL or secret. 400 without `client`, 404 for an unknown client. The sign-off button says "Countersign and send to {client}" only when `ready`; otherwise "Countersign" with `reason` under it.

## Decisions (`POST /api/decisions`)
`{"item": "deal|receipt:<id>|alert:<id>", "action": "approve|edit|hold|reject", "kind": "answer|catch.resolved", "by": "<reviewer name, firm.json>", "note": "...", "at": ISO}`. When the case is known (named by the item; for `alert:<id>` the `case_id` must hold that alert), the stored decision also carries `signed_on: {"figures": [{"id", "pence"}], "sources": [{"file", "row"|"page"|"line"|"message_id"|"attachment"|"cell"}]}`: the case's figures and alert amounts, and each distinct source they and the alerts cite at sign-off, so the log still shows what was approved after a rebuild. Additive: entries logged before it have no `signed_on`, and readers treat it as "figures not recorded". The content hash joins each source once #203 lands. Saved server-side (n8n webhook when `N8N_DECISION_WEBHOOK` is set, else the SQLite `decisions` table when `COUNTERSIGN_DB` is set (self-hosted, `via: "sqlite"`), else Vercel KV/Blob if configured, else the response says `persisted:false` and the UI says so; never pretend).

**Kind (#456).** A decision also carries `kind`: `"answer"` (the default: a reviewer's verdict on a reply, receipt or alert) or `"catch.resolved"` ("Mark as dealt with" on a catch, item `alert:<id>`). The route stores it on every new decision and refuses any other value with 400. A resolved catch is a record, not an approval of an answer, so it never carries `delivery` and never sends, whatever its `action` or `text`. Additive: entries logged before it have no `kind`, and readers treat them as `"answer"` (`kindOf()` in `web/lib/decisionLog.ts`; types `DecisionKind`, `DECISION_KINDS`).

**Deliver (#453).** An approve body may carry `deliver: boolean`, the sign-off button's promise at click time ("Countersign and send" is `true`, "Countersign" is `false`). With `deliver: false` the decision is save-only: it is logged with its checked `text` as usual, the delivery webhook is never called, and it carries `delivery: {"state": "not_sent", "reason": "saved without sending, as the button said"}`. Absent, the route behaves as before (sends when ready); `true` does not force a send that the checks below refuse. Any other value is 400.

**Delivery (#412).** An `approve` decision of kind `answer`, and only that, carries `delivery: {"state": "sent"|"not_sent"|"failed", "reason": "<plain words for the UI>"}`, on the stored decision and at the top of the response. The signed text is sent only for a signed-in reviewer (with `COUNTERSIGN_AUTH` off it is `not_sent`, since anyone could post), only when it passed the figure re-check (a dropped text is `not_sent` with the dropped reason) and `GET /api/delivery-status` for the case's own client would say `ready` (otherwise `not_sent` with that reason). The send is one `POST` to `N8N_DELIVERY_WEBHOOK` with the header-auth secret `N8N_DELIVERY_SECRET` in header `N8N_DELIVERY_HEADER` (default `x-countersign-secret`; both must match the n8n "Countersign decisions header" credential) and body `{"decision_id", "idempotency_key", "item", "case_id", "client_id", "channel", "text", "by", "at", "action": "approve"}`, also sent as an `idempotency-key` header. `decision_id` is `d-` + 24 hex of SHA-256 over item, client and text, so the same decision posted twice sends once (the second says `not_sent`, "already sent"). The workflow answers when it ends (`responseMode: lastNode`): `sent` needs a 2xx whose JSON has `"status": "delivered"` (the Deliveries row, written only after Telegram took the text), or the log node's `{"error"}` when that row failed after the send (`sent`, reason "its Deliveries log row was not written"). An error status, Gate's `{"deliver": false, "reason"}` or an unreachable webhook is `failed` and the reviewer may retry. A timeout after 8s, or a 2xx without that confirmation, is `failed` with "check the client's chat", and that decision is not sent again. Nothing is retried silently. The result line shows `delivery.reason`.

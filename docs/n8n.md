# n8n: Flow State side challenge

Two n8n workflows take a recurring finance task off Fiona's desk and still leave the decision with her.

| Workflow | File | Runs | Tools connected |
| --- | --- | --- | --- |
| Larkhall bank-change hold | `n8n/bank-change-hold.json` | On every supplier email that is forwarded to its webhook | Webhook, Code, n8n Data Table, Email (SMTP), Wait |
| Larkhall decision log | `n8n/decision-log.json` | On every Approve / Edit / Hold in the web app | Webhook (from Vercel), n8n Data Table |

## Set up (about 5 minutes)

1. **Data Table.** In n8n, open *Overview → Data tables → Create data table*, name it `Decisions log`, and add five string columns: `item`, `action`, `by`, `note`, `at`.
2. **Import.** *Workflows → Create workflow → ⋯ menu → Import from file*, pick `n8n/decision-log.json`. Repeat in a new workflow for `n8n/bank-change-hold.json`.
3. **Point the Data Table nodes at the table.** Open each node called *Decisions log* / *Log Fiona's decision* and pick `Decisions log` from the list if it isn't already selected (it is matched by name).
4. **Email node** (bank-change hold only). Open *Email Fiona (TEST)*, create an SMTP credential for a test mailbox, and replace `TEST_SENDER` and `TEST_RECIPIENT` with addresses the team controls. Never a real supplier or client.
5. **Activate** both workflows (toggle at top right), then copy the *Production URL* of the *Decision in* webhook (`…/webhook/larkhall-decisions`).
6. **Vercel.** Project → *Settings → Environment Variables* → add `N8N_DECISION_WEBHOOK` = that production URL, for Production and Preview. Redeploy.

Use test connections and test mailboxes only, and keep credentials (SMTP passwords, n8n URLs with keys) out of the demo recording.

## What each one does

**Bank-change hold.** POST a supplier email to `/webhook/larkhall-bank-change`:

```json
{ "from": "accounts@bluebell-coffee.test", "subject": "Updated bank details", "invoice_id": "BCI-5549", "amount": 4324.00 }
```

The Code node checks the sender domain against the known suppliers (`bluebellcoffee.test`, `meridiangreencoffee.test`, `altiplanocoffee.test`, `pressmarkpackaging.test`). An unknown or look-alike domain (hyphen, digit swap or up to two characters different) on a bank-details email gives `HOLD`. The result is logged to the Data Table and returned to the caller straight away (`{status, reason, invoice_id, log_id}`). On `HOLD` it emails the test recipient with the reason and a resume link, then waits.

**Decision log.** The web app's `/api/decisions` POSTs `{item, action, by, note, at}`. The workflow stores the row and returns `{stored: true, id}`; the app passes `id` back to the screen as proof the decision was persisted. Without `N8N_DECISION_WEBHOOK` the app returns `persisted: false` and says so.

## Where Fiona intervenes

The *Fiona approves* Wait node. Nothing after a `HOLD` happens until she has phoned the supplier on their known number and POSTs her decision to the resume link in the email, for example `{"action": "hold", "note": "Bluebell confirmed no bank change"}`. *Log Fiona's decision* then writes her row to the same Data Table. In the web app, her Approve / Edit / Hold clicks are logged by the decision-log workflow.

## Manual steps it saves

- Reading every supplier email for bank-detail changes and comparing the sender domain letter by letter against the supplier list.
- Remembering to put the bill on hold and telling the person who pays it.
- Keeping an audit trail of who approved or held what, and when (one Data Table instead of notes and spreadsheets).

## Try it

```sh
curl -X POST "$N8N_URL/webhook/larkhall-bank-change" -H 'content-type: application/json' \
  -d '{"from":"accounts@bluebell-coffee.test","subject":"Updated bank details","invoice_id":"BCI-5549","amount":4324}'
```

Expect `"status":"HOLD"` and a test email. All data is synthetic.

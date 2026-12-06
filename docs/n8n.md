# n8n workflows

Twenty workflows run beside the app on n8n Cloud. They read the same JSON the live site serves, keep money maths in Code nodes or the engine, and leave every decision with Fiona.

| Workflow | File | Trigger | Credentials to set | Setup |
| --- | --- | --- | --- | --- |
| Bank-change hold | `n8n/bank-change-hold.json` | Webhook `larkhall-bank-change` | SMTP (test mailbox) | [below](#set-up-about-5-minutes) |
| Decision log | `n8n/decision-log.json` | Webhook `larkhall-decisions` | None | [below](#set-up-about-5-minutes) |
| Telegram agent | `n8n/telegram-agent.json` | Telegram trigger | Telegram API ("Telegram bot") | [Telegram agent](#telegram-agent) |
| WhatsApp agent | `n8n/whatsapp-agent.json` | Webhook `larkhall-whatsapp` | Twilio API ("Twilio account") | [WhatsApp agent](#whatsapp-agent) |
| Daily cash watch | `n8n/cash-watch.json` | Daily 07:30 | Larkhall Telegram bot | [below](#cash-watch-and-receipt-chase) |
| Weekly receipt chase | `n8n/receipt-chase.json` | Mondays 09:00 | Larkhall Telegram bot | [below](#cash-watch-and-receipt-chase) |
| Receipt drop-off | `n8n/receipt-dropoff.json` | Telegram photo/document | Larkhall Telegram bot | [below](#set-up-about-5-minutes) |
| Email receipts | `n8n/email-receipts.json` | Email Trigger (IMAP), test mailbox | IMAP ("Receipts mailbox (TEST)"), Larkhall Telegram bot | [below](#email-receipts) |
| Supplier inbox triage | `n8n/inbox-triage.json` | Webhook `countersign-inbox` | Countersign inbox header, Anthropic API, Larkhall Telegram bot | [below](#set-up-about-5-minutes) |
| Injection guard | `n8n/injection-guard.json` | Called by inbound message workflows | Larkhall Telegram bot | [below](#set-up-about-5-minutes) |
| Fiona bot commands | `n8n/fiona-commands.json` | Called by the Telegram router | None: it returns `{ chatId, text }` and the router's *Send command reply* sends it | [below](#set-up-about-5-minutes) |
| VAT quarter reminders | `n8n/vat-reminders.json` | Daily 08:00 | Larkhall Telegram bot | [below](#set-up-about-5-minutes) |
| Weekly audit pack | `n8n/weekly-audit-pack.json` | Fridays 17:00 | Larkhall Telegram bot | [below](#set-up-about-5-minutes) |
| Friday client round-up | `n8n/friday-roundup.json` | Fridays 16:00 | Larkhall Telegram bot | [below](#set-up-about-5-minutes) |
| Desk digest | `n8n/desk-digest.json` | Weekdays 08:00 | Larkhall Telegram bot | [below](#set-up-about-5-minutes) |
| Overdue-question watch | `n8n/deadline-watch.json` | Hourly | Larkhall Telegram bot | [below](#set-up-about-5-minutes) |
| Nightly watch | `n8n/nightly-watch.json` | Daily 02:00 | Larkhall Telegram bot | [below](#set-up-about-5-minutes); replace `https://WATCH_URL/new_catches.json` with the published `new_catches.json`; run `python -m engine watch` each night between 00:00 and 02:00 London time, or pass `--today` with the London date of the 02:00 run: the workflow sends only catches raised that date, so an evening run before midnight would be skipped; replace `https://WATCH_ACK_URL/ack` with an endpoint that runs `python -m engine watch-ack --state <file> --ack <posted JSON>` (unacked catches are sent again, labelled "not delivered <date>") |
| Workflow error alert | `n8n/error-alert.json` | Error trigger (set as other workflows' Error workflow) | Larkhall Telegram bot | [below](#set-up-about-5-minutes) |
| Countersigned to client | `n8n/countersigned-to-client.json` | Webhook `countersigned` | Countersign decisions header, Larkhall Telegram bot | [below](#set-up-about-5-minutes); approved, non-empty text only, to the client's own chat (`chat_id` in the payload, from `firm.json` `clientTelegramChats`); none, nothing sent |
| Activity feed | `n8n/activity-feed.json` | Webhook `countersign-activity` | Countersign activity header | [below](#set-up-about-5-minutes); set `N8N_ACTIVITY_FEED` on Vercel or `/automations` shows "Not connected" |

## Importing a workflow

1. In n8n: **Workflows → Create workflow → ⋯ menu → Import from file**, and pick the JSON from `n8n/`. One workflow per file.
2. Open every node with a warning triangle. These are the nodes that need a credential: the exports name a placeholder (for example "Telegram bot" or "Twilio account") but carry no secret, so pick or create your own.
3. Replace any `TEST_SENDER`, `TEST_RECIPIENT`, `TEST_CHAT_ID` or `TEST_CLIENT_CHAT_ID` with an address or chat the team controls. Never a real supplier or client.
4. **Execute workflow** once with test data, then switch it to **Active** (top right). Every file imports inactive.
5. For webhook workflows, copy the **Production URL** from the trigger node; the test URL only works while the editor is open.

### Telegram agent: sub-workflow ids and allow-list

The Telegram router starts *Run receipt drop-off* and *Run bot command* by workflow **id**, not by name (n8n reads the value as an id either way). The committed export carries placeholders from `n8n/ids.json` (`RECEIPT_DROPOFF_WORKFLOW_ID`, `FIONA_COMMANDS_WORKFLOW_ID`).

1. Import `n8n/receipt-dropoff.json` and `n8n/fiona-commands.json` first. Each workflow's id is the last part of its editor URL (`…/workflow/<id>`).
2. Copy `n8n/ids.json` to a file outside the repo, put the two ids in it, and build the router with them: `COUNTERSIGN_N8N_IDS=<that file> node n8n/build.mjs --out <dir>`. Import `<dir>/telegram-agent.json`. (Or import the committed export and pick the two workflows by id in those nodes.) Real ids only build with `--out`, so they never land in `n8n/`.
3. **Allow-list.** Set `ALLOWED_CHAT_IDS` to the team's comma-separated chat ids, as an n8n variable (*Overview → Variables*) or, where variables aren't available, an environment variable. It falls back to the `TEST_CHAT_ID` placeholder. Any other chat gets one line, "This bot only answers its firm's reviewers.", and nothing else: no deal replies, voice answers, receipts or `/queue`, `/case`, `/held`. Never commit a real chat id.

The workflows call the live app at `https://larkhall-deal-check.vercel.app` (`/data/deal.json`, `/api/voice`). The WhatsApp agent sends voice notes to `/api/transcribe` on the mirror (`https://harmony.tailb80b97.ts.net:10000`). If you deploy your own copy, change those URLs in the HTTP Request nodes.

## Bank-change hold and decision log (Flow State side challenge)

These two take a recurring finance task off Fiona's desk and still leave the decision with her.

| Workflow | File | Runs | Tools connected |
| --- | --- | --- | --- |
| Larkhall bank-change hold | `n8n/bank-change-hold.json` | On every supplier email that is forwarded to its webhook | Webhook, Code, n8n Data Table, Email (SMTP), Wait |
| Larkhall decision log | `n8n/decision-log.json` | On every Approve / Edit / Hold in the web app | Webhook (from Vercel), n8n Data Table |

## Set up (about 5 minutes)

1. **Data Table.** In n8n, open *Overview → Data tables → Create data table*, name it `Decisions log`, and add nine string columns: `item`, `action`, `by`, `note`, `at`, `kind`, `signed_on`, `delivery_state`, `delivery_reason`. On an existing table add the last four in order (open the table → *Add column*) before importing this version of the workflow, or the insert fails on the unknown column. Rows written before `kind` existed count as `answer`.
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

## Telegram agent

Maya messages the bot and gets the checked answer back. Live bot: [@larkhall_fiona_bot](https://t.me/larkhall_fiona_bot).

- "Can I take it?" (or anything about the deal or Steamline) gets the verdict headline, the Bluebell payment hold and the one question for Maya, read from `deal.json`.
- "What if 30 days?" or "what if 18%" goes to `/api/voice`, which answers from the engine's precomputed scenarios.
- A voice note is downloaded, sent to `/api/voice` for ElevenLabs speech-to-text, and answered as text ("Heard: …") plus an MP3 of the answer.

Every reply says it's a draft and that Fiona confirms before anything goes to Steamline.

### Set up the bot

1. **Create the bot.** In Telegram, open a chat with [@BotFather](https://t.me/BotFather), send `/newbot`, give it a display name, then a username ending in `bot`. BotFather replies with the bot's **token**, which looks like `123456789:AA…`. Treat it as a password: don't paste it into the repo, an issue or a recording.
2. **Optional:** in BotFather, `/setdescription` and `/setuserpic` so Maya knows who she is talking to.
3. **Add the credential in n8n.** **Credentials → Add credential → Telegram API**, paste the token as the *Access Token*, and save it (name it `Telegram bot` to match the export).
4. **Import** `n8n/telegram-agent.json` as above and pick that credential on the Telegram nodes: *Telegram in*, *Download voice note*, *Send voice transcript + answer*, *Send spoken answer*, *Reply on Telegram*, *Send command reply* and *Not a reviewer*. Set the sub-workflow ids and `ALLOWED_CHAT_IDS` as in [Telegram agent: sub-workflow ids and allow-list](#telegram-agent-sub-workflow-ids-and-allow-list).
5. **Activate** the workflow. The Telegram trigger registers its webhook with Telegram when the workflow goes active, so there is nothing to paste into BotFather. A bot can only have one webhook, so activate it in one n8n instance only.
6. **Test:** open the bot and send `/start` or "can I take it?". You should get the verdict and the £4,324.00 Bluebell hold. Send a voice note asking "what if 30 days" to check ElevenLabs.

Voice needs `ELEVENLABS_API_KEY` set on the Vercel project. Without it `/api/voice` can't transcribe, and the bot replies "Voice off: no ElevenLabs key. Type the question instead."

## WhatsApp agent

The same agent on WhatsApp, through the Twilio WhatsApp Sandbox. Twilio trial accounts can only open a conversation with pre-approved templates and only reach numbers that joined the sandbox, so this is for team numbers until it moves to a paid sender. The app also has its own route for this (`/api/whatsapp`, see [whatsapp.md](whatsapp.md)); use one or the other as the sandbox webhook.

1. **Credential:** **Credentials → Add credential → Twilio API**, with the Account SID and Auth Token from the Twilio Console. Name it `Twilio account` and pick it on *Download voice note* (Twilio media URLs need it).
2. **Import** `n8n/whatsapp-agent.json`, activate it, and copy the Production URL of *WhatsApp in (Twilio)* (`…/webhook/larkhall-whatsapp`).
3. **Twilio:** Console → Messaging → Try it out → WhatsApp sandbox settings, set "When a message comes in" to that URL, method POST. Each team phone joins the sandbox by sending `join <code>` to the sandbox number.
4. **Allow-list (optional):** if your n8n instance allows environment variables, set `WHATSAPP_ALLOWED` to comma-separated team numbers. Other numbers get "This number is not set up for Larkhall." If it isn't set, the sandbox's own join list is the only gate.

The reply goes back as TwiML in the webhook response, so the workflow needs no send credential.

## Cash watch and receipt chase

Both are bound to pure modules (`n8n/lib/cashWatch.mjs`, `n8n/lib/receiptChase.mjs`) and read the synthetic JSON the app serves.

- **Cash watch.** Finds the lowest balance in the next 30 days of `deal.json`'s forecast (with the deal, else without). Below £0 or deeper than the usual mid-month dip, it alerts Fiona on Telegram (`TEST_CHAT_ID`). Known answer: -£9,104.81 on 11 Mar 2027.
- **Receipt chase.** Lists the missing receipts in `receipts.json` (4, £403.20 today) in one plain message to Maya. Fiona approves the exact text on Telegram (send and wait); **Send it** posts it to `TEST_CLIENT_CHAT_ID` and logs it to the `Chases` Data Table, **Hold** stops. Nothing missing sends nothing.

## Email receipts

The third intake channel (#226): a client or supplier emails a receipt to a dedicated mailbox and it lands in the same intake as Telegram, WhatsApp and the upload page — stored once by content hash, checked read, proposed match, Fiona approves.

1. **Credential:** **Credentials → Add credential → IMAP**, pointing at the team's test mailbox. Name it `Receipts mailbox (TEST)` and pick it on *Receipt mail in*. Never a real client mailbox.
2. **Allow-list (optional):** set `EMAIL_RECEIPTS_ALLOWED` to comma-separated sender fragments (same convention as `WHATSAPP_ALLOWED`). If it isn't set, the mailbox itself is the only gate — keep it dedicated to receipts.
3. **Import** `n8n/email-receipts.json` and activate it. Mails without a photo or PDF attachment, or from unlisted senders, are skipped; stored files ping Fiona on Telegram (`TEST_CHAT_ID`).

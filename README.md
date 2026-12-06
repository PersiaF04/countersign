<div align="center">

# Countersign

**A review desk for accounting firms.** Clients ask questions ("Can we take this order?", "Why was I paid less?"); an AI agent checks each one against the client's own books, with every figure traced to its source file.
The accountant reviews the agent's answer and countersigns it. Nothing reaches the client until they do.
The model never does money maths: code computes every figure, and a checker rejects any draft whose £ amounts or dates don't match.

<!-- badges:start -->
<p align="center">

[![CI](https://github.com/PersiaF04/countersign/actions/workflows/ci.yml/badge.svg)](https://github.com/PersiaF04/countersign/actions/workflows/ci.yml) ![hack](https://img.shields.io/badge/kind-hack-orange) ![ALFRD Hackathon](https://img.shields.io/badge/event-ALFRD%20Hackathon%202026-black) ![Python 3.12](https://img.shields.io/badge/engine-Python%203.12-3776AB) ![Next.js](https://img.shields.io/badge/web-Next.js-000)

</p>
<!-- badges:end -->

</div>

> **Try it**
> - Live site: **https://larkhall-deal-check.vercel.app** (mirror: https://harmony.tailb80b97.ts.net:10000)
> - Ask the agent on Telegram: [@larkhall_fiona_bot](https://t.me/larkhall_fiona_bot). Type "can I take it?" or "what if 30 days", or send a voice note.
> - The client's own view of a case: https://larkhall-deal-check.vercel.app/client/larkhall (`/maya` redirects here; any client: `/client/<id>`)
> - Second example client, Sam Hughes: https://larkhall-deal-check.vercel.app/hughes
>
> All people, businesses and figures are synthetic.

_Built at the ALFRD hackathon (London, 5 Dec 2026, Alfrd x Cognition track) as Larkhall deal check, where it **placed 2nd**._ The submission details are under [Hackathon submission](#hackathon-submission).

## Since the hackathon (in progress)
The hack version is above. Since the event we have been turning it into a product a firm could run. None of this is live until its PR merges and the workflow is published; the [n8n workflows](#live-features) table says what is.

- **n8n runs the week around the desk:** a morning desk digest, a deadline watch, a cash watch and receipt chase on Telegram, delivery of each countersigned reply to the client, failure alerts, receipt drop-off, supplier-inbox triage (phish-proof), an injection guard on every client message, VAT reminders, a weekly audit pack and a Friday client round-up. Fiona approves anything that reaches a client.
- **An Automations page** in the app lists every workflow and shows its live runs.
- **Phone-first desk:** the reviewer can clear the queue one-handed (44px targets, Approve always in reach), and the client view is built for the phone link the client opens.
- **A cases API** (`/api/cases`) so every workflow reads the same checked figures as the desk.
- **Reviewer on Telegram:** `/queue`, `/case <client>` and `/held` from the existing bot; voice notes in and spoken replies out through ElevenLabs.
- **Receipt drop-off:** a client sends a photo of a receipt; a narrow model read (`/api/receipt-read`) gets amount and date, code matches it to a missing receipt, and the reviewer approves the match. A read that fails or is replayed never matches.
- **Calmer type, shape and motion:** one sans for words and figures, mono only for file and row references, squarer buttons and tags, and short entrances that switch off under reduced motion.

- **Any firm, not one pack:** firm and client manifests, a catch library, an evidence store, receipt and email intake, and a nightly watch. See [Use it for any firm](#use-it-for-any-firm).

Built by Claude and Devin working in parallel swarms; open PRs: [countersign/pulls](https://github.com/PersiaF04/countersign/pulls).

## Use it for any firm
The hack answered questions for one synthetic firm from one data pack. The engine now runs from config and evidence files, so a new firm or client needs no code. Plan: [`docs/prd/general-product.md`](docs/prd/general-product.md). File formats: [`engine/CONTRACT.md`](engine/CONTRACT.md).

### A firm is two kinds of file
- **`firm.json`:** firm name, reviewers, sign-off line, channels, timezone and Telegram bot. The web app, engine and n8n read names from it; a test fails if a sample name is hard-coded elsewhere.
- **`clients/<id>/client.json`**, one per client: the evidence files (kind, path, parser), the checks to run with their parameters, and the email addresses or domains that belong to the client.

The sample firm is `samples/keane-keith/`, with three clients (`larkhall`, `jordan-lee`, `carter`).

### Run it
```bash
python -m engine run --client samples/keane-keith/clients/jordan-lee --out web/public/data --today 2026-12-06
```
This loads the client's evidence into the store, runs each check, and writes one file per check plus `catches.json`, every catch in ranked order (commit only `catches.json`).

```bash
python -m engine watch --clients samples/keane-keith/clients --state <state.json> --out <dir>
```
The nightly watch runs every client and lists only the catches the reviewer has not been told about: new ones, ones whose figures or sources changed, and ones whose earlier batch was never acknowledged. The n8n *Nightly watch* workflow sends that list to the reviewer on Telegram at 02:00, never to the client. After sending, it posts an ack (`python -m engine watch-ack`); a catch without an ack is sent again, labelled "not delivered". Setup: [`docs/n8n.md`](docs/n8n.md).

```bash
python -m engine payments --client samples/keane-keith/clients/larkhall --run <run.csv|std18.txt> --out web/public/data
```
The payment-run check marks each line of a payment file `pass`, `hold` or `check` before it goes to the bank, with a sourced reason for each. It compares the payee's bank details with those on the bills, looks for bank-change emails, first-time payees, unusual amounts and duplicates, and writes `payment_run.json` plus a CSV of held lines. Sample runs are synthetic, in `samples/keane-keith/clients/larkhall/payment-runs/`.

### Catch library (`engine/catches/`)
Each catch is a pure function over evidence rows. It returns an alert with a severity, an amount, a deadline, the rule it relies on and the rows it came from.

| Catch | What it catches | Rule it cites |
|---|---|---|
| `vat_threshold` | UK-taxable turnover over the last 12 months near or over the VAT threshold (£90,000), with the date to tell HMRC | GOV.UK: Register for VAT |
| `assistant_contradiction` | A client's AI assistant calls an amount income or the client's own money when the client said otherwise, or said nothing; the matching bank line is attached | HMRC BIM31015: business receipts |
| `missing_receipts` | Outgoing bank lines with no receipt or invoice (same pence, within 3 days, similar supplier) | No rule link; cites each bank line |
| `tax_pot` | How much of each payment in to set aside for income tax and Class 4 NI, including the allowance taper, 45% band and finance-cost credit | GOV.UK Income Tax rates 2026-27, via `reference/rates.md` |
| `bank_change` | A "new bank details" message from an unusual domain or first-time sender, tied to the invoice it would divert. Manifests can list it: payees come from the client's `bill_pdf` rows, messages from `email` rows (Larkhall does) | NCSC: business email compromise (phone a number already on file) |
| `rank` | Not a check: orders catches by severity, then days to deadline, then money at risk | - |

A deposit protection catch and a generic CIS catch are in progress and not merged yet.

### Evidence store and intake
- **Evidence store** (`engine/evidence.py`): every file is stored once by content hash, so re-importing the same file changes nothing. Every row keeps firm, client, file id, hash, row or page, and an excerpt. Reads filter by firm at the store. A revised file at the same manifest path supersedes the old one; byte-identical files at two paths share one entry until one of them is revised. Writes take a per-client lock and the index is written atomically. A file adapter and a SQLite one pass the same contract tests.
- **Self-hosted storage** (#339): set `COUNTERSIGN_DB` to a SQLite file path (absolute is safest) and evidence rows, cases, decisions, the audit log and sign-in all go in that one WAL database, with `firm_id` in every query. Originals are content-addressed under `COUNTERSIGN_FILES`, else `<db>.files/`. Unset, the file adapters run and the static deploy is unchanged. Backups and the reasoning are in [`docs/decisions.md`](docs/decisions.md).
- **Receipt intake** (`engine/intake.py`): one path for Telegram, WhatsApp, email and upload. A receipt read that fails or is replayed is kept but never matches. A match is a proposal until a reviewer approves it.
- **Email intake** (`engine/email_intake.py`): takes a raw `.eml` from any provider. It routes by the firm's plus-address, then by the sender against the client's addresses. Anything else goes to the reviewer's inbox, never to a guessed client. Body text is data, only searched for bank-change signals.

### Trust guarantees
- Every figure is computed in code and carries its sources. The model writes words only.
- Before anything is sent, `/api/decisions` checks the signed text again on the server against that case's figures. A £ amount or date that matches no figure is refused, so a hand-made request can't send an unchecked figure.
- Each decision stores the figures and sources it was signed on, so the log still shows what was approved after a rebuild.
- The Telegram bot answers only chats on the `ALLOWED_CHAT_IDS` allow-list. Any other chat gets one line and nothing else.

### Not decided yet, and sample-only
- **Needs a decision:** the database, file storage and sign-in provider for real firms. Inbound email needs no provider choice: any service that forwards the raw message posts it to `/api/inbound-email/<token>` ([docs/api.md](docs/api.md)).
- **Security & data:** `/security` (linked from the landing footer) states where data lives, encryption, retention, deletion and the services that see it.
- **Sample-only today:** all three clients and their files are synthetic. The Receipts tab shows a recorded intake run, not the live store. The n8n exports carry placeholders (`TEST_CHAT_ID`, `WATCH_URL`, `TEST_HOST`) to replace at import. There is no upload screen or sign-in yet, and no real client data is in scope.

## Cases
A **case** is one client question that the agent checks and an accountant signs off. Larkhall and Hughes are two example clients from the Keane & Keith synthetic pack:

- **Larkhall Coffee Roasters** (deal check): Maya asks whether she can take a big wholesale order. The walkthrough below follows this case.
- **Hughes Build & Renovate** (CIS check): Sam Hughes asks why he was paid less; the agent finds CIS deducted at the wrong rate.

Each kind of check maps onto one `Case` shape, so a new client or check needs a new adapter, not a new page. See [`docs/product/cases.md`](docs/product/cases.md).

## What it does in 60 seconds
1. **Maya asks.** On 1 Dec at 18:34 she forwards Steamline's offer to Fiona on WhatsApp: "did you see the email?? can I take it??". Steamline wants 1,400 kg a month for 12 months from 11 Jan 2027, pays 60 days after invoice, and needs an answer by 11 Dec 2026.
2. **The agent reads her records.** The Python engine goes through her bank lines, bills, supplier price lists, spreadsheet and emails. Every figure it produces keeps the file and row, page or message it came from.
3. **It stops a payment.** A "new bank details" email for Bluebell invoice BCI-5549 came from `bluebell-coffee.test`, not `bluebellcoffee.test`. The £4,324.00 payment is held until someone phones Bluebell on its known number.
4. **It forecasts her cash with and without the deal.** On 60-day terms her lowest balance is -£9,104.81 on 11 Mar 2027. On 30-day terms it is £10,335.33 on 9 Feb 2027. Staying on 60 days needs £19,506.90 of extra cash first.
5. **It drafts Fiona's answer.** "Yes, only if Steamline pays in 30 days or Maya raises cash first, and the price can be reviewed", plus one question for Maya: how much weight Arch Rival loses in roasting, and how many kilos she can roast in a week. The model writes the draft; a checker rejects it if any £ amount or date doesn't match the engine.
6. **Fiona decides.** She approves, edits or holds. Nothing reaches Maya until she does, and each decision is saved to the decision log (n8n, with a KV store behind it).
7. **Maya sees the outcome** on her own page (`/client/larkhall`, the generic client view), or asks follow-ups ("what if 30 days?") on Telegram or WhatsApp, by text or voice.

## Live features
- **Live agent run on the deal screen** (`web/components/AgentRun.tsx`): reads Maya's files, extracts Steamline's offer, checks supplier emails, forecasts cash and drafts Fiona's reply step by step, each step showing its evidence and whether the draft was a live model call or a recorded replay.
- **n8n workflows** (Cloud instance; JSON exports in `n8n/`):

  | Workflow | File | Status |
  |---|---|---|
  | Bank-change hold | [`n8n/bank-change-hold.json`](n8n/bank-change-hold.json) | **Active** |
  | Decision log | [`n8n/decision-log.json`](n8n/decision-log.json) | **Active** |
  | WhatsApp agent | [`n8n/whatsapp-agent.json`](n8n/whatsapp-agent.json) | **Active** |
  | Telegram agent | [`n8n/telegram-agent.json`](n8n/telegram-agent.json) | **Active** |
  | VAT quarter reminders | [`n8n/vat-reminders.json`](n8n/vat-reminders.json) | **Active** |
  | Weekly audit pack | [`n8n/weekly-audit-pack.json`](n8n/weekly-audit-pack.json) | **Active** |
  | Daily cash watch | [`n8n/cash-watch.json`](n8n/cash-watch.json) | Imported, **off** |
  | Weekly receipt chase | [`n8n/receipt-chase.json`](n8n/receipt-chase.json) | Imported, **off** |
  | Receipt drop-off | [`n8n/receipt-dropoff.json`](n8n/receipt-dropoff.json) | Ready to import |
  | Supplier inbox triage | [`n8n/inbox-triage.json`](n8n/inbox-triage.json) | Ready to import |
  | Injection guard | [`n8n/injection-guard.json`](n8n/injection-guard.json) | Ready to import |
  | Fiona bot commands | [`n8n/fiona-commands.json`](n8n/fiona-commands.json) | Ready to import |
  | Friday client round-up | [`n8n/friday-roundup.json`](n8n/friday-roundup.json) | Ready to import |
  | Desk digest | [`n8n/desk-digest.json`](n8n/desk-digest.json) | Ready to import |
  | Overdue-question watch | [`n8n/deadline-watch.json`](n8n/deadline-watch.json) | Ready to import |
  | Nightly watch (new catches to the reviewer) | [`n8n/nightly-watch.json`](n8n/nightly-watch.json) | Ready to import; set `WATCH_URL` and `WATCH_ACK_URL` |
  | Workflow error alert | [`n8n/error-alert.json`](n8n/error-alert.json) | Ready to import |
  | Countersigned to client | [`n8n/countersigned-to-client.json`](n8n/countersigned-to-client.json) | Ready to import |
  | Activity feed | [`n8n/activity-feed.json`](n8n/activity-feed.json) | Ready to import |
- **WhatsApp agent via Twilio Sandbox** (`/api/whatsapp`): team numbers only; answers Maya's questions (text or voice note) from `deal.json`, and every reply passes the figure check or falls back to "I'll check with Fiona".
- **Voice what-if** (`VoiceAsk`): ask a scenario by voice (ElevenLabs speech-to-text) or by typing.

Setup for every workflow: [`docs/n8n.md`](docs/n8n.md). The Telegram agent needs two import steps there: the receipt drop-off and bot-command sub-workflow ids (placeholders in `n8n/ids.json`) and the `ALLOWED_CHAT_IDS` allow-list. Where it goes next: [`ROADMAP.md`](ROADMAP.md).

## Channels
Maya doesn't have to open a web page. The same checked figures answer her wherever she asks.

| Channel | Status | How it works |
|---|---|---|
| **Telegram** | **Live**: [@larkhall_fiona_bot](https://t.me/larkhall_fiona_bot) | n8n workflow [`n8n/telegram-agent.json`](n8n/telegram-agent.json). "Can I take it?" gets the verdict, the Bluebell hold and the one question; "what if 30 days" or "18%" goes to the what-if engine. Voice notes are transcribed by ElevenLabs and answered as text plus a spoken reply. |
| **WhatsApp** | **Built**, team numbers only | Twilio Sandbox into `/api/whatsapp` and the n8n workflow [`n8n/whatsapp-agent.json`](n8n/whatsapp-agent.json), voice notes included. Twilio trial accounts can only start a conversation with pre-approved templates, so it is limited to numbers that joined the sandbox until it moves to a paid sender. See [`docs/whatsapp.md`](docs/whatsapp.md). |
| **Email** | **Built**, off until configured | In: any provider forwards raw mail to `/api/inbound-email/<token>` ([docs/api.md](docs/api.md)). Out: a countersigned reply to a client whose channel is email goes by SMTP from the firm's mailbox when `COUNTERSIGN_SMTP_URL` and `COUNTERSIGN_MAIL_FROM` are set ([engine/CONTRACT.md](engine/CONTRACT.md), Email delivery). |
| **Voice** | **Live** with a key | ElevenLabs speech-to-text (`scribe_v1`) on the deal screen's "Ask" box (`/api/voice`) and for voice notes on both chat channels (`/api/transcribe`). Without a key the UI says "Voice off" and falls back to typing. |

Chat replies come from `deal.json` and the engine's precomputed scenarios, never from free model text. The WhatsApp route also runs the figure check, and anything that fails it becomes "I'll check with Fiona". Spoken answers use ElevenLabs text-to-speech.

## Design
- **Workspace shell** (`web/components/Workspace.tsx`): Karthik's sidebar design is the main screen; working-paper reference codes in the left gutter link each section.
- **Approvals restyle**: the reviewer's approvals queue uses a dark approvals language with status pills (ok, missing, pending, held, info) and compact approval rows with per-row and bulk approve.

## Architecture

![Countersign architecture in six bands. People and channels: the reviewer (Fiona) at the desk, the client on WhatsApp and Telegram, forwarded email, and Xero (planned). Automation: n8n workflows for the Telegram and WhatsApp agents behind an injection guard, sending the countersigned reply to the client, receipt drop-off, inbox triage and chase, and the 02:00 nightly watch for the reviewer. Web app: the desk with case and client pages, /api/decisions that re-checks the signed text, the figure checker, and passkey sign-in (planned). Engine: the client manifest feeds engine run, which runs the generic checks and the catch library (VAT threshold, assistant contradicts, missing receipts, tax pot, bank change, deposit protection, CIS) and ranks the catches; intake turns receipts and emails into evidence, engine watch reports only new or changed catches, and the payment-run check marks each payee pass, hold or check. Data: the CaseStore, firm.json and the sample firm pack, the content-hashed, firm-isolated EvidenceStore, and the SQLite adapters for the self-hosted instance. Model: the LLM writes words and extracts only; every figure comes from code. Teal arrows mark the trust spine: every £ cites its source row, the figure checker blocks unsupported £ and dates, and nothing is sent before countersign.](docs/architecture/overview.svg)

Open [`overview.excalidraw`](docs/architecture/overview.excalidraw) at [excalidraw.com](https://excalidraw.com) to edit it; `node docs/architecture/render.mjs docs/architecture/overview.excalidraw` re-exports the SVG.

<details>
<summary><b>Mermaid view</b>: the hack's deal-check flow, channels and voice path</summary>

```mermaid
flowchart LR
  Maya(["Maya: #quot;can I take it??#quot;"]) -->|WhatsApp + Steamline email| Web
  Pack[(Keane & Keith pack<br/>bank, bills, price lists,<br/>spreadsheet, emails)] --> Engine
  Engine[Python engine<br/>money maths + sources] -->|deal.json| Web[Countersign review desk<br/>Next.js on Vercel]
  Devin[Supplier & evidence module<br/>built by Devin] --> Engine
  Web -->|draft reply| Model[LLM, output checked<br/>against computed figures]
  Fiona([Fiona]) -->|Approve / Edit / Hold| Web
  Web -->|decision| N8N[n8n: save + notify test inbox]
  Pack --> Hughes[Second client reader<br/>Sam Hughes, CIS] -->|hughes.json| Web
  Maya -->|text or voice note| TG["Telegram bot<br/>@larkhall_fiona_bot"]
  Maya -.->|sandbox numbers only| WA[WhatsApp via Twilio]
  TG --> N8N
  WA --> N8N
  N8N -->|what-if, transcription| ChatAPI["/api/voice + /api/transcribe"]
  ChatAPI --> Voice[ElevenLabs<br/>speech-to-text + spoken answer]
```

Every box, flow and planned part, with notes, is in [`docs/architecture/architecture.yaml`](docs/architecture/architecture.yaml).

</details>

## The problem
Steamline offers Maya 1,400 kg a month (10x her biggest café), 60 days to pay, a 12-month fixed price, reply by 11 December. Fiona has to answer from three months of bank lines, bills, price lists, a spreadsheet, emails and WhatsApp, where the dangers are buried: a look-alike "new bank details" email aimed at a £4,324 bill, a supplier price list that expires before the fixed-price year, and a cash gap from paying for beans weeks before Steamline pays.

## What it found
Real engine output on Maya's files (`web/public/data/deal.json`, built by `python -m engine.build`):

- **Phish caught:** a look-alike "new bank details" email (from `bluebell-coffee.test`, not `bluebellcoffee.test`) asks for Bluebell invoice BCI-5549 to be paid to a new account. **£4,324.00 held** until Bluebell is phoned on its known number.
- **Lowest balance with the deal on 60-day terms: -£9,104.81 on 11 Mar 2027.** Maya would be overdrawn.
- **Lowest balance with 30-day terms: £10,335.33 on 9 Feb 2027.**
- **Extra cash needed on 60 days: £19,506.90**, to stay above the usual mid-month dip.
- **The mid-month dip is about £10.4k** (£10,402.09 on average, Sep to Nov). Month-end balances hide it because rent, wages and supplier runs land around the 16th to 19th.
- **Margin £9.36 per kg** before labour and energy (price £19.50/kg, cost £10.14/kg at 15% roast loss); **break-even £10.14 per kg**, materials only.
- **Verdict: "Yes, only if"** Steamline pays in 30 days or Maya raises cash first, and the fixed price gets a review clause (Bluebell's price list ends 31 Dec 2026).
- **Same engine, another client** (`engine/clients/hughes.py` → `hughes.json`, page `/hughes`): Brixmoor has deducted CIS from Sam Hughes at 30% under the wrong verification number (V9012345099 on its paper statement; his is V9012345001), **£578.00 too much** on HB-0425, 0430, 0435 and 0440, and **£5,346.00** of Brixmoor money only shows in the Thameside file Sam sent this week. Invoice and statement amounts are transcribed from the PDFs and photo; the bank side is read and checked against them.

## How it works
- **Code reads every file and does all the money maths**; every figure keeps its source (file + row/page/message). See `engine/CONTRACT.md`.
- **The model has two narrow jobs, both checked**: extract the offer, draft the reviewer's reply. A checker rejects any draft whose £ amounts or dates don't match computed figures.
- **People stay in charge**: the reviewer approves, edits or holds; nothing goes to the client without their sign-off.

Spec: [`docs/PRD.md`](docs/PRD.md) · Build brief: [`BRIEF.md`](BRIEF.md) · Decisions: [`docs/decisions.md`](docs/decisions.md) · Architecture model: [`docs/architecture/architecture.yaml`](docs/architecture/architecture.yaml)

## Demo
Screens from the live site (https://larkhall-deal-check.vercel.app), taken with Playwright.

| | Desktop (1440 px) | Phone (390 px) |
|---|---|---|
| **Deal check** (`/`): Fiona's screen | <img src="docs/screens/deal-desktop.png" alt="Fiona's deal check: Maya's WhatsApp question, the agent's summary, sign-off buttons and the red payment-held alert for Bluebell invoice BCI-5549" width="480"> | <img src="docs/screens/deal-phone.png" alt="Deal check on a phone" width="180"> |
| **Hughes** (`/hughes`): second client | <img src="docs/screens/hughes-desktop.png" alt="Hughes CIS check: Brixmoor deducting at 30% under the wrong verification number, £578.00 too much, with source files for every figure" width="480"> | <img src="docs/screens/hughes-phone.png" alt="Hughes CIS check on a phone" width="180"> |
| **Maya's view** (`/maya`) | <img src="docs/screens/maya-desktop.png" alt="Maya's view: the verdict, the offer terms, the four conditions and the one question for her" width="480"> | <img src="docs/screens/maya-phone.png" alt="Maya's view on a phone" width="180"> |

## Built today / reused / mocked
- **Built today (from 10:30):** everything in `engine/` and `web/`.
- **Reused:** Keane & Keith synthetic data pack (`samples/keane-keith/pack/`) and its MIT starter.
- **What is mocked:** nothing in the engine; every figure is computed from the pack files. Around it:
  - **Draft replay fallback:** with no API key, a model timeout/error or an empty reply, `/api/draft` returns the recorded `web/public/data/replay/draft.json` (which passes the figure check) with `replayed: true` and a `replay_reason`. The agent run shows "Recorded replay, not a live model call (reason)"; the review screen shows "Replayed draft: no model key configured."
  - **Decisions:** stored only when `N8N_DECISION_WEBHOOK` is set. Otherwise `/api/decisions` returns `persisted: false` and the UI says "Not saved: …" (e.g. "no decision store connected, shown here only").
  - **Intake proposals:** the Receipts tab reads `web/public/data/intake-larkhall.json`, a recorded run of `engine/intake.py` matching on the WhatsApp receipts (labelled "Recorded replay" in the UI). Approve/Reject go to `/api/decisions` as `receipt:<match_id>`, not to the engine evidence store.
  - **Bank-change hold:** `/api/hold` posts to the live n8n bank-change webhook (default URL built in), so holds are logged for real; on failure it returns `logged: false, mode: "offline"`.
  - **WhatsApp off:** without Twilio env, `/api/whatsapp` and `/api/whatsapp/send` return `status: "whatsapp off"` and send nothing.
  - **Voice off:** without an ElevenLabs key the UI shows "Voice off: no ElevenLabs key" and falls back to typed input.
  - **Pocket FD:** `/api/voice-reply` speaks a countersigned reply only with `ELEVENLABS_API_KEY` and `VOICE_REPLY_SECRET` (sent by n8n as `x-voice-reply-secret`); otherwise it returns `spoken: false` with a `fallback_reason` and `/channels` shows "voice not connected". The phone on `/channels` is a sample replay. Its "Ask it yourself" box posts to `/api/voice` with a `case_id`: the answer is built from that case's engine figures and its own rule (no model), spoken only with an ElevenLabs key, and labelled a draft until the reviewer countersigns.
  - **Payment run upload:** `/payments` shows the last run `python -m engine payments` wrote. A file picked or dropped there is not checked or stored; the screen says "Not checked" and gives the engine command.
  - Packaging cost per kg assumes 10 kg per carton.
  - The Steamline delivery plan (weekly deliveries from 11 Jan, invoiced on delivery) is an assumption.

## Run it
```bash
python -m pytest engine/tests
python -m engine.build
cd web && npm ci && npm run dev
```

## Hackathon submission
Route: **Advise**, reached **Level 2** (voice what-if working)
Clients: Larkhall Coffee Roasters and Hughes Build & Renovate (Keane & Keith pack)
What it does: when Maya asks "can I take it??" about Steamline's 1,400 kg/month, 60-day order, it reads her bank, bills, price lists, spreadsheet and emails, catches a fake supplier bank-details email, forecasts her cash with and without the deal, and gives Fiona a "yes, only if …" with every number traced to its file, plus the one question to ask Maya.
Already existed before 10:00: nothing of ours. We use the Keane & Keith data pack and its MIT starter.
Showcase: yes
Live demo: https://larkhall-deal-check.vercel.app
Workspace layout (Karthik's sidebar design) is the main screen: https://larkhall-deal-check.vercel.app/

### Team
Dilan, Karthik, Persia.

### How we used Devin
- **Devin built the supplier and evidence module** (Bluebell PDF + e-invoice reconciliation without double counting, payee-change detection, price-list checks) **and the receipts check**, from written briefs, through PRs.
- **Devin Review reviewed our PRs.** Claude, Codex and Devin worked as a coordinated swarm on small PRs.

#### Devin PRs
- [#12](https://github.com/PersiaF04/countersign/pull/12) feat(web): receipts tab with per-row and bulk approve
- [#13](https://github.com/PersiaF04/countersign/pull/13) feat(engine): receipts engine for Tom's Q3 queries (Tab 2)
- [#14](https://github.com/PersiaF04/countersign/pull/14) feat(engine): supplier and evidence module
- [#16](https://github.com/PersiaF04/countersign/pull/16) feat(engine): VAT check per sales line; reproduce £828 refund overstatement
- [#20](https://github.com/PersiaF04/countersign/pull/20) feat(web): WhatsApp agent via Twilio Sandbox
- [#24](https://github.com/PersiaF04/countersign/pull/24) chore(data): regenerate deal.json (VAT flag, richer phish alert)
- [#26](https://github.com/PersiaF04/countersign/pull/26) feat(web): honest offline fallbacks and replay data for API routes
- [#27](https://github.com/PersiaF04/countersign/pull/27) fix(web): anti-slop audit, remove hardcoded figures and dishonest labels
- [#28](https://github.com/PersiaF04/countersign/pull/28) fix(web): say why the draft fell back to the recorded reply
- [#37](https://github.com/PersiaF04/countersign/pull/37) style(web): restyle Fiona's approvals queue to a dark approvals language

### One thing we'd change to support more clients
Per-client readers behind one `Figure`/source contract. Today the readers know Larkhall's files. Each new client (Sam's CIS jobs, Ellie's Etsy shop) would get its own reader that emits the same `Figure` (value + file + row/page/message), so the forecast, verdict, checker and review screen work unchanged.

### Level reached
Level reached: **Level 2**, with voice working (voice what-if on the deal screen, voice notes on WhatsApp).

## Credit
Data: "Keane & Keith synthetic data, Alfrd" (CC BY 4.0). Starter code (`samples/keane-keith/pack/starter`): MIT. All people, businesses and figures are fictional.

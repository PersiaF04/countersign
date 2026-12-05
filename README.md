<div align="center">

# Larkhall deal check

[![CI](https://github.com/PersiaF04/larkhall-deal-check/actions/workflows/ci.yml/badge.svg)](https://github.com/PersiaF04/larkhall-deal-check/actions/workflows/ci.yml)
![hack](https://img.shields.io/badge/kind-hack-orange)
![ALFRD Hackathon](https://img.shields.io/badge/event-ALFRD%20Hackathon%202026-black)
![Python 3.12](https://img.shields.io/badge/engine-Python%203.12-3776AB)
![Next.js](https://img.shields.io/badge/web-Next.js-000)

**Before a small business says yes to a big deal, our agent reads its own records and tells the accountant: can they afford it, what makes it safe, and the one question to ask.**

</div>

Route: **Advise**, reached Level 2 (voice what-if) _(placeholder: team confirms at submission)_
Clients: Larkhall Coffee Roasters (Keane & Keith pack)
What it does: when Maya asks "can I take it??" about Steamline's 1,400 kg/month, 60-day order, it reads her bank, bills, price lists, spreadsheet and emails, catches a fake supplier bank-details email, forecasts her cash with and without the deal, and gives Fiona a "yes, only if …" with every number traced to its file, plus the one question to ask Maya.
Already existed before 10:00: nothing of ours. We use the Keane & Keith data pack and its MIT starter.
Showcase: yes
Live demo: https://larkhall-deal-check.vercel.app
Workspace view (sidebar layout, same data and API): https://larkhall-deal-check.vercel.app/workspace.html

## At a glance

[![Architecture overview: Maya, the data pack, the Python engine, Fiona's review screen, the API, the LLM, Fiona and n8n](docs/architecture/overview.svg)](docs/architecture/overview.excalidraw)

_Hand-drawn overview. Open [`docs/architecture/overview.excalidraw`](docs/architecture/overview.excalidraw) in [excalidraw.com](https://excalidraw.com) to edit it._

```mermaid
flowchart LR
  Maya(["Maya: #quot;can I take it??#quot;"]) -->|WhatsApp + Steamline email| Web
  Pack[(Keane & Keith pack<br/>bank, bills, price lists,<br/>spreadsheet, emails)] --> Engine
  Engine[Python engine<br/>money maths + sources] -->|deal.json| Web[Fiona's review screen<br/>Next.js on Vercel]
  Devin[Supplier & evidence module<br/>built by Devin] --> Engine
  Web -->|draft reply| Model[LLM, output checked<br/>against computed figures]
  Fiona([Fiona]) -->|Approve / Edit / Hold| Web
  Web -->|decision| N8N[n8n: save + notify test inbox]
```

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

## How it works
- **Code reads every file and does all the money maths**; every figure keeps its source (file + row/page/message). See `engine/CONTRACT.md`.
- **The model has two narrow jobs, both checked**: extract the offer, draft Fiona's reply. A checker rejects any draft whose £ amounts or dates don't match computed figures.
- **People stay in charge**: Fiona approves, edits or holds; nothing goes to Maya without her.

Spec: [`docs/PRD.md`](docs/PRD.md) · Build brief: [`BRIEF.md`](BRIEF.md) · Decisions: [`docs/decisions.md`](docs/decisions.md) · Architecture model: [`docs/architecture/architecture.yaml`](docs/architecture/architecture.yaml)

## Demo
_(video link and screenshots at submission)_

## Built today / reused / mocked
- **Built today (from 10:30):** everything in `engine/` and `web/`.
- **Reused:** Keane & Keith synthetic data pack (`data/pack/`) and its MIT starter.
- **Mocked:** nothing in the engine; every figure is computed from the pack files. Around it:
  - The draft reply falls back to a labelled replay ("Replayed draft: no model key configured") without an API key.
  - Decisions are only stored when the n8n webhook is configured; otherwise the UI says "Not saved".
  - Voice falls back to typed input without an ElevenLabs key.
  - Packaging cost per kg assumes 10 kg per carton.
  - The Steamline delivery plan (weekly deliveries from 11 Jan, invoiced on delivery) is an assumption.

## Team
Dilan, Karthik, Persia.

## How we used Devin
- **Devin built the supplier and evidence module** (Bluebell PDF + e-invoice reconciliation without double counting, payee-change detection, price-list checks) **and the receipts check**, from written briefs, through PRs.
- **Devin Review reviewed our PRs.** Claude, Codex and Devin worked as a coordinated swarm on small PRs.

## One thing we'd change to support more clients
Per-client readers behind one `Figure`/source contract. Today the readers know Larkhall's files. Each new client (Sam's CIS jobs, Ellie's Etsy shop) would get its own reader that emits the same `Figure` (value + file + row/page/message), so the forecast, verdict, checker and review screen work unchanged.

## Level reached
Level reached: Level 2 (voice what-if). _Placeholder: the team confirms before submitting._

## Run it
```bash
python -m pytest engine/tests
python -m engine.build
cd web && npm ci && npm run dev
```

## Credit
Data: "Keane & Keith synthetic data, Alfrd" (CC BY 4.0). Starter code: MIT. All people, businesses and figures are fictional.

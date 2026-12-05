<div align="center">

# Larkhall deal check

[![CI](https://github.com/PersiaF04/larkhall-deal-check/actions/workflows/ci.yml/badge.svg)](https://github.com/PersiaF04/larkhall-deal-check/actions/workflows/ci.yml)
![hack](https://img.shields.io/badge/kind-hack-orange)
![ALFRD Hackathon](https://img.shields.io/badge/event-ALFRD%20Hackathon%202026-black)
![Python 3.12](https://img.shields.io/badge/engine-Python%203.12-3776AB)
![Next.js](https://img.shields.io/badge/web-Next.js-000)

**Before a small business says yes to a big deal, our agent reads its own records and tells the accountant: can they afford it, what makes it safe, and the one question to ask.**

</div>

Route: **Advise**, reached Level _(update at submission)_
Clients: Larkhall Coffee Roasters (Keane & Keith pack)
What it does: when Maya asks "can I take it??" about Steamline's 1,400 kg/month, 60-day order, it reads her bank, bills, price lists, spreadsheet and emails, catches a fake supplier bank-details email, forecasts her cash with and without the deal, and gives Fiona a "yes, only if …" with every number traced to its file, plus the one question to ask Maya.
Already existed before 10:00: nothing of ours. We use the Keane & Keith data pack and its MIT starter.
Showcase: yes
Live demo: _(Vercel link added on deploy)_

## At a glance

```mermaid
flowchart LR
  Maya([Maya: "can I take it??"]) -->|WhatsApp + Steamline email| Web
  Pack[(Keane & Keith pack<br/>bank, bills, price lists,<br/>spreadsheet, emails)] --> Engine
  Engine[Python engine<br/>money maths + sources] -->|deal.json| Web[Fiona's review screen<br/>Next.js on Vercel]
  Devin[Supplier & evidence module<br/>built by Devin] --> Engine
  Web -->|draft reply| Model[LLM, output checked<br/>against computed figures]
  Fiona([Fiona]) -->|Approve / Edit / Hold| Web
  Web -->|decision| N8N[n8n: save + notify test inbox]
```

## The problem
Steamline offers Maya 1,400 kg a month (10x her biggest café), 60 days to pay, a 12-month fixed price, reply by 11 December. Fiona has to answer from three months of bank lines, bills, price lists, a spreadsheet, emails and WhatsApp, where the dangers are buried: a look-alike "new bank details" email aimed at a £4,324 bill, a supplier price list that expires before the fixed-price year, and a cash gap from paying for beans weeks before Steamline pays.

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
- **Mocked:** _(kept current: anything not live is listed here and labelled in the UI)_

## Team and how we used Devin
Dilan, Karthik, Persia. Devin built the supplier and evidence module (Bluebell PDF + e-invoice reconciliation without double counting, payee-change detection, price-list checks) from a written brief, through PRs reviewed by Claude. Claude, Codex and Devin worked as a coordinated swarm on small PRs.

## Run it
```bash
python -m pytest engine/tests
python -m engine.build
cd web && npm ci && npm run dev
```

## Credit
Data: "Keane & Keith synthetic data, Alfrd" (CC BY 4.0). Starter code: MIT. All people, businesses and figures are fictional.

# BRIEF: Larkhall deal check (swarm goal)

**Hard deadline:** feature freeze 14:00 London, video recorded 14:30, submission 15:00 (Sat 5 Dec 2026). Prefer a working, traced Level 1 over breadth. Read `docs/PRD.md` (the spec), `AGENTS.md` (rules) and `engine/CONTRACT.md` (engine → web JSON) first.

## The idea (Persia's team, in their words)
Before a small business says yes to a big deal, our agent reads its own records and tells the accountant: can they afford it, what makes it safe, and the one question to ask. Every number links to the file it came from. Fiona approves before anything goes to the client. User: Fiona (accountant, Keane & Keith). Buyer: the firm. Client: Maya, Larkhall Coffee Roasters, asking "can I take it??" about Steamline's 1,400 kg/month, 60-day, 12-month fixed-price order.

## Primary action and wow moment
Entry URL `/` opens Fiona's screen **from Maya's WhatsApp message** with Steamline's email attached. First thing on screen: a **red alert**: a look-alike Bluebell bank-details email aimed at the £4,324.00 BCI-5549 bill, payment held. Then the verdict "Yes, only if …", the cash chart with and without the deal with the lowest point marked, every figure clickable to its source row, one question for Maya, and Approve / Edit / Hold that is saved.

## Stack (recorded in docs/decisions.md)
- `engine/`: Python 3.12, standard library (+ pytest). Reads `samples/keane-keith/pack/` (or `$COUNTERSIGN_PACK`) (Keane & Keith synthetic pack, Larkhall subset) and writes `web/public/data/deal.json` + `receipts.json` per `engine/CONTRACT.md`. The JSON is committed so Vercel needs no Python.
- `web/`: Next.js (App Router) + TypeScript + Tailwind v4 `@theme` tokens, shadcn components restyled, Recharts or hand SVG for the chart. Deployed on Vercel (root dir `web/`). `/api/decisions` saves decisions; `/api/draft` calls the model (env `ANTHROPIC_API_KEY`); every external call has a replay fallback (`web/public/data/replay/*.json`) so the demo works offline.
- CI: GitHub Actions on ubuntu-latest: `pytest engine/tests`, `npm ci && npm run build` in `web/`.

## Build order (each item = one small PR; dependencies in brackets)
1. **Engine readers** (bank CSV exists in `engine/bank.py`): sales invoices + remittances (Pilgrim £2,217.20 = LCR-1218+1224+1231), card statements, `spreadsheet/Larkhall accounts 2026-27.xlsx` Cafes/Green coffee tabs (openpyxl not allowed: parse xlsx zip XML with stdlib), price lists, supplier bills. Every record keeps its source.
2. **Steamline offer extraction** from `this-week/larkhall/email/2026-12-01_1830_fwd_steamline_supply.eml`: deterministic parse + field checks (kg, start, terms, months, fixed price, reply-by); a failed check becomes "needs a person"; re-import is idempotent (hash). [1]
3. **Cash forecast** Dec 2026–Jun 2027, daily running balance, with and without the deal: money in = kg × price, received 60 days after each invoice; money out = green coffee (cost/kg from price lists & bills, ÷ (1 − roast loss 15%)) on 30-day terms, packaging/courier per kg; baseline from Sep–Nov run-rate. Outputs: margin/kg, lowest balance + date, extra cash needed, break-even price. Also compute the **mid-month dip** below month-end in Sep–Nov from the running balance. [1]
4. **Verdict + flags**: "yes_only_if" with conditions computed (30-day terms or a deposit of £X; price-review clause because the Bluebell price list expires 31 Dec 2026 and Meridian/Altiplano bill in USD). Each flag cites a rule URL (gov.uk late payment / Commercial Payments Bill factsheet; VAT VFOOD7720 coffee beans, VFOOD4220 hot drinks). [3]
5. **Supplier & evidence module (DEVIN owns this, via its own PR)**: Bluebell PDF + UBL XML counted once (match on invoice ID); phish fingerprint: `bluebell-coffee.test` vs known `bluebellcoffee.test`, new sort code/account vs history → alert on BCI-5549 £4,324.00, payment held; price-list expiry check; VAT rate per sales line (verify the claimed "VAT refund overstated by ≥£828"; only show it if the code reproduces it). Swarm: do not build this item; leave `engine/suppliers.py` to Devin and integrate when merged.
6. **`engine/build.py`** writes `deal.json` per contract; test that every Figure has ≥1 source and every source file exists. [1–4]
7. **Web: Fiona's screen** from `deal.json`: chat bubble trigger + attached email, red alert card, verdict, cash chart (two lines, low point marked), figure chips that open a source drawer (file, row, excerpt), assumptions with sliders (roast loss) that recompute client-side using the formulas exported in JSON, "What I can't tell", question for Maya, Approve/Edit/Hold. Clear labels on anything mocked. [6]
8. **`/api/decisions`** persists (n8n webhook if `N8N_DECISION_WEBHOOK`, else returns `persisted:false` and the UI shows "not saved"). **`/api/draft`**: model drafts Fiona's WhatsApp reply to Maya; a **figure checker** rejects the draft if any £ amount or date isn't in deal.json figures; show a rejected draft state. Replay fallback when no key. [7]
9. **README standard + architecture** kept current (see README).
10. IF TIME: voice (ElevenLabs) "what if 30 days?" re-runs the forecast with payment_days=30 and speaks the answer, user must confirm; n8n bank-change hold flow (document in `docs/n8n.md`, export JSON in `n8n/`); Steamline reply pack.
11. ADD-ON Tab 2 receipts (only after 7–8 work; Devin may take it): Tom's 7 queried items from `clients/larkhall/email/2026-11-27_1415_tom_query_list_q3.eml`; after this-week the missing list must be exactly £84.00, £82.80, £144.00, £92.40; £300 explained as stall float; £68.40 and £126.00 receipts arrived via WhatsApp.
12. LAST: pre-demo checklist: fresh eyes test of `/` from screenshots, README fields complete, mocks labelled.

## Acceptance checks
- `pytest engine/tests` green, including known answers: £20,779.62 (30 Nov), Pilgrim row 17 £2,217.20, BCI-5549 £4,324.00.
- Every figure on screen opens a source that exists in `samples/keane-keith/pack/`.
- Running `python -m engine.build` twice gives identical JSON.
- Vercel production deploy of main renders `/` with the red alert, verdict, chart and Approve working (or honestly "not saved").
- No secrets committed. Nothing mocked without a label.

## First-run checklist
`python -m pytest engine/tests` → `python -m engine.build` → `cd web && npm ci && npm run dev` → open `/`.

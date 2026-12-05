# Final plan: Larkhall deal check (5 Dec 2026, 13:15)
Merges PROJECT-OUTLINE.md, Karthik_idea.txt, ADD-ON-RECEIPTS.md, CONTEXT.md, the handbook and the Larkhall guide.

Track: Alfrd × Cognition, Agents in the Middle · Route: **Advise** (aim Level 2) · Client: Larkhall Coffee Roasters (Maya)
User: Fiona (Keane & Keith) · Buyer: the accounting firm · Benefits: Maya

## Problem
Steamline offers Maya 1,400 kg/month (10x her biggest café), 60 days from invoice, 12-month fixed price, reply by 11 Dec. She asks "can I take it??". Fiona must answer from 3 months of bank lines, bills, price lists, a spreadsheet, emails and WhatsApp, where the dangers are buried.

## Product
Before a small business says yes to a big deal, the agent reads its records and tells the accountant: can they afford it, what makes it safe, and the one question to ask. Every number links to its source file. Fiona approves before anything reaches the client.

## Tab 1: Deal check (core). MUST HAVE by 14:00
1. Opens from Maya's "can I take it??" with Steamline's email; fields extracted and checked, asks a person if a check fails, no duplicate on reimport.
2. Red warning first: fake Bluebell bank-details email (`bluebell-coffee.test` vs `bluebellcoffee.test`) aimed at the **£4,324.00 BCI-5549** bill due 9 Dec. Payment held: "phone Bluebell on their known number".
3. Verdict "Yes, only if ___", in code: 30-day terms or a deposit, and a price-review clause (Bluebell price list expires 31 Dec; two suppliers bill in USD).
4. Cash chart with and without the deal, lowest point marked; mid-month dip (~£10k below month-end) from the running balance.
5. Click any number → bank row, bill or email.
6. "What I can't tell" + one question for Maya (roast loss). Labelled: roast loss 15%, capacity unknown, Steamline reliability unknown.
7. Approve / Edit / Hold, saved.
8. AI-drafted reply; checker rejects any £ or date not matching a computed figure.
9. Each flag cites its UK rule (gov.uk late payment; VAT VFOOD7720 beans, VFOOD4220 hot drinks).

IF TIME (in order): voice "what if 30 days?" (ElevenLabs, L2) → VAT refund overstated by ≥£828 (verify in code) → n8n bank-change hold → Steamline reply pack → new-file drop with no code change.

## Tab 2: Receipts check (ADD-ON, Chase-route extra, route stays Advise)
Build only after Tab 1 items 1–9 work. Reuses readers, sources panel, Approve and send-to-test-inbox.
- Tabs: Ready for you / Missing a receipt / Just approved, counts in code.
- Row: supplier, date, card or bank, amount, receipt chip; tap opens receipt and bank row side by side.
- Approve per row + Approve all (total in code), saved.
- "How we checked them": receipt attached / amount to the penny / date match, X of Y.
- "Receipts we asked for": who, when, which channel.
- Chase draft to Maya listing what's missing; Fiona approves; sent to a TEST RECIPIENT the team controls only.
- A receipt arriving in this-week moves from Missing to Ready by itself.
- **Scope: Tom's 7 items only** (not all 63 receipts). Expected after this-week: £300 explained (stall float), £68.40 and £126.00 received, still missing £84.00, £82.80, £144.00, £92.40.
- Receipt reading: model reads amount/date/supplier; validator rejects reads whose amount isn't printed on the receipt; unsure → "needs a person".
- Owner: Karthik + Devin once the supplier module is merged. Hard cut at 14:15: if not working, it becomes the pitch line.
- Answers to Dilan's gaps: test inbox/WhatsApp only (rules); built only after Tab 1 works.

## Pitch only
Same engine for Sam (£578 CIS over-deducted, wrong verification number) and Ellie ("Is Etsy worth it?").

## Build
- Code reads files and does all money maths; the model does two narrow, checked jobs (extract the email, draft the reply), plus receipt reads in Tab 2.
- Every record keeps file + row/page/message.
- Known-answer tests: 30 Nov balance £20,779.62; Pilgrim £2,217.20 = LCR-1218 + 1224 + 1231; BCI-5549 £4,324.00; Bluebell PDF+XML counted once; card purchases not double-counted; Tab 2 missing list = £84.00, £82.80, £144.00, £92.40.
- Stack: Python engine (pack starter format) → JSON; Next.js screen on Vercel; public GitHub repo.

## Who
| Who | Builds |
|---|---|
| Persia + Claude | Repo, PRD, issues; readers; forecast with/without deal; verdict; mid-month dip; tests |
| Karthik + Devin | Supplier/evidence module (Bluebell PDF+XML, £4,324 phish, price-list expiry, VAT per line); email extraction; reply checker; then Tab 2 receipts |
| Dilan + Codex | Screen on Vercel (chart, click-through, Approve/Edit/Hold, tabs); n8n; README; quote; demo script; recording; submit |

## Submission
- README (handbook template): route + level, client, what it does, what existed before 10:00, Showcase: yes; built today / reused / mocked; Dilan, Karthik, Persia; how Devin was used; credit "Keane & Keith synthetic data, Alfrd". Tab 2 labelled as a Chase-route extra.
- Video ≤2:00, human narration: 15s who + moment · 75s agent on Maya's files (phish hold, verdict, click-through, asks a person; Tab 2 for ~10s if built) · 30s quote that changed the build, one scaling change, same engine for Sam/Ellie.
- Show a failure on purpose (checker rejects a bad draft). Someone outside the build tries it.

## Timeline
| Time | Must have |
|---|---|
| 13:30 | Repo, PRD, issues; Devin and Codex briefed; Vercel connected |
| 13:50 | Readers + forecast pass known answers; phish caught |
| 14:00 | Freeze Tab 1 items 1–9 |
| 14:15 | If-time items; Tab 2 cut-off; someone else tries it |
| 14:30 | Record |
| 15:00 | Submitted |

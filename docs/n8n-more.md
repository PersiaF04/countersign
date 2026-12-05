# Two more n8n workflows: receipt chase and cash watch

Both read the same JSON the live app serves (https://larkhall-deal-check.vercel.app/data/), so n8n and the app always agree. Money maths stays in Code nodes, not a model. Every message goes to test recipients only (`TEST_RECIPIENT`, `TEST_SENDER`, `TEST_CHAT_ID`), and the JSON holds no credentials: each node names a placeholder credential you swap for your own.

| Workflow | File | Runs | Tools connected | Where Fiona decides | Manual minutes saved a week |
| --- | --- | --- | --- | --- | --- |
| Receipt chase | `n8n/receipt-chase.json` | Mondays 09:00 (Europe/London) | App JSON, email, Telegram, n8n Data Table | The "Send and wait for approval" email: **Send it** or **Hold** | About 20: no cross-checking the card list against receipts and no drafting the chase |
| Cash watch | `n8n/cash-watch.json` | Daily 07:30 (Europe/London) | App JSON, email | The alert email links to the app, where she approves or holds the deal | About 25: no opening the forecast each morning (5 a day) |

## Receipt chase

1. **Every Monday 09:00** (Schedule trigger).
2. **Get receipts.json** (HTTP GET `/data/receipts.json`). If the file is missing, the node carries on and the next step uses Tom's known missing items: £84.00 on 3 Oct, £82.80 on 16 Oct, £144.00 on 11 Nov, £92.40 on 18 Nov (£403.20).
3. **Build chase message** (Code): one plain message to Maya listing each missing receipt and the total. Nothing missing means nothing is sent.
4. **Fiona approves** (Send email, *Send and wait for response*, double approval): Fiona gets the draft at `TEST_RECIPIENT` and the run pauses until she clicks.
5. **Approved?** (IF): only if she approved, **Send to TEST channel** (Telegram to `TEST_CHAT_ID`).
6. **Log to Chases table** (Data Table insert, sent or held): `sent_at`, `to`, `count`, `total`, `approved_by`, `outcome`, `source`.

## Cash watch

1. **Every day 07:30** (Schedule trigger).
2. **Get deal.json** (HTTP GET `/data/deal.json`).
3. **Check next 30 days** (Code): takes `series.with_deal` (or `without_deal` if there is no deal series), finds the lowest balance in the next 30 days, and compares it with a £0 floor and the usual mid-month dip (median of each month's lowest balance between the 10th and 20th).
4. **Breach?** (IF): on a breach, **Alert Fiona** at `TEST_RECIPIENT` with the date, the amount, why it is a breach and a link to the live app. Otherwise the run stops.

Checked against today's `deal.json`: on 5 Dec the next 30 days stay above £17,305.23, so no alert goes out. From 20 Feb it would flag -£9,104.81 on 11 Mar 2027.

## Import

1. In n8n: **Workflows → Import from File**, choose `n8n/receipt-chase.json`, then `n8n/cash-watch.json`.
2. **Overview → Data tables → Create** a table named `Chases` with columns `sent_at`, `to`, `count`, `total`, `approved_by`, `outcome`, `source` (all string except `count`, a number).
3. Create credentials and select them on the nodes that show a placeholder: an SMTP account ("TEST SMTP (placeholder)") and a Telegram bot ("TEST Telegram bot (placeholder)").
4. Replace `TEST_SENDER`, `TEST_RECIPIENT` and `TEST_CHAT_ID` with addresses and a chat the team controls.
5. **Execute workflow** once to check it, then switch it to **Active**. Both import inactive.

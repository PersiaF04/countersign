# Cases: the product's core shape

The product is a review desk for an accounting firm, not a single client's page. A **case** is one client question, such as "Can we take this order?" or "Why was I paid less?". The agent checks the case against the books, and a reviewer signs it off.

- **Contract:** `web/lib/cases.ts` defines `Case`. Adapters map each engine output onto it: `fromDeal` for deal checks (Larkhall) and `fromCis` for CIS checks (Hughes). A new kind of check needs a new adapter, not a new page.
- **Routes (target):**
  - `/` is the reviewer's queue: every open case across clients, held money first.
  - `/cases/[id]` is one case, in one layout for every kind:
    1. question and verdict
    2. alerts
    3. key figures
    4. evidence (collapsed)
    5. draft reply
    6. sign-off
  - `/clients` and `/clients/[id]` list a client's cases.
  - `/client/[id]` is the client's own phone view.
- **Kinds today:**

  | `kind` | Adapter | Engine output | Client comes from | `atRisk` (pence) |
  | --- | --- | --- | --- | --- |
  | `deal-check` | `fromDeal` | `deal.json` | adapter | held payments in `alerts` |
  | `cis-check` | `fromCis` | `hughes.json` | `client`, `name`, `contact` | money owed back in `alerts` |
  | `receipts-chase` | `fromReceipts` | `receipts.json` | `client`, `name`, `contact` | sum of `missing` receipts |
  | `vat-check` | `fromVatFlag` | `deal.json` flag `vat.refund_overstated` | adapter | the flag's `amount` (output VAT missing) |
  | `channel-check` | `fromChannel` | `marram-moth.json` | `client`, `name`, `contact` | 0: no `alerts`, it weighs channel fees and holds no money |

  A VAT check is `needs-review` with no `alerts`, no `question` and no `modules`. `ask` is the client's own spreadsheet cell that raised it (VAT!B5), `verdict.conditions` holds the flag's detail and rule, and `raw` is the flag. Only flags with their own computed `amount` become cases; the rest stay as notes on the deal check.

  A receipts chase is always `needs-review` with no `alerts`. Its title counts the missing receipts ("4 receipts missing for Q3"), `verdict.conditions` has one line per queried item (missing, ready to approve or explained), `verdict.figures` holds the missing amounts and `figures` holds every queried amount. `ask` is the firm's query email.
- **Queue order:** `CASES` is sorted: held money (`on-hold`) first, then the earliest `due`, then cases with no `due`, largest `atRisk` first.
- **Case modules:** extra panels appear only when `case.modules` says so: the `cash` chart, the `scenarios` voice what-if, the `cis` invoice table and the `receipts` query list. With `modules.receipts`, `case.raw` is `receipts.json` (shape in `engine/CONTRACT.md`): render `raw.items`, each with `status` `ready|missing|explained` and its `amount` Figure.
- **Copy:** UI text never hard-codes a client or contact name. It reads `case.client.name` and `case.client.contact`.

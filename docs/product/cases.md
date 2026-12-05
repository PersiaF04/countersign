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
- **Case modules:** extra panels appear only when `case.modules` says so: the `cash` chart, the `scenarios` voice what-if, and the `cis` invoice table.
- **Copy:** UI text never hard-codes a client or contact name. It reads `case.client.name` and `case.client.contact`.

# Alfrd patterns, side by side with Countersign

Study of Alfrd's public product pages (2026-12-06), to borrow working patterns and wording for the countersign desk.

**Sources, public only, no sign-up:** the product page https://alfrdhq.com/, its Markdown "agent view" https://alfrdhq.com/site.md, and https://alfrdhq.com/llms.txt.
Alfrd has no public docs (https://alfrdhq.com/docs is a 404), no demo video, and no product screenshots beyond the animated cards on the home page.
So every pattern below comes from those cards and that copy. Captures are in [`alfrd/`](alfrd/).

**Rule: borrow patterns and wording conventions, never the brand.** No Alfrd logo, colours, typefaces, pastel card frames, window chrome, spreadsheet grid or isometric diagrams.
Countersign keeps its own art direction ([DESIGN.md](../DESIGN.md), "the ledger at night"). If a screen could be mistaken for an Alfrd product, it is wrong.

## What Alfrd shows

| Pattern | What it looks like | Where | Capture |
| --- | --- | --- | --- |
| Approval per item | A "Review" card: **PROPOSED** tag, entry title "Accrual · cost incurred", Dr/Cr lines, one **Approve and post** button for that entry | Home, first product card | [review-card.png](alfrd/review-card.png), [cards.webm](alfrd/cards.webm) |
| Reason in one line | "August service, invoiced 3 September. Accrued to August." under the title | Same card; copy "writes the entry with the reason on it in one line" | [review-card.png](alfrd/review-card.png) |
| Evidence on the decision | **Invoice** and **Bank line** chips under the entry, beside the button; "where is the support for this" is one click | Same card; "The paperwork is already attached" | [review-card.png](alfrd/review-card.png) |
| Asks instead of guessing | **Needs you · 1 item**: "Paid Northgate Consulting, but nothing says which month the work covers." | Same card; "Where the evidence will not carry one, it asks you instead" | [needs-you.png](alfrd/needs-you.png) |
| Result state | Button becomes **Posted**; footer reads "Posted with both documents attached" | Same card, end of the animation | [cards.webm](alfrd/cards.webm) |
| Nothing auto-posts | "A person approves each entry before it posts"; "A qualified person approves it before it counts" | site.md, "Who approves the work?" and Company | text only |
| Results land in the ledger | Journal lines land in a sheet with **Accruals** and **Bank** tabs; "Xero and QuickBooks stay exactly where they are. Alfrd is the front end, not the system of record." | Home, second and third cards | [journal-card.png](alfrd/journal-card.png), [plugs-card.png](alfrd/plugs-card.png) |
| Walk it back down | Five layers (Data, Ontology, Treatment, Ledger, Learning); Treatment "stops instead of guessing" | Home, "Five layers. One auditable chain." | [layers-treatment.png](alfrd/layers-treatment.png) |
| The reviewer they write for | "The external accountant · Signing off work you did not do … the question is whether you agree, not whether you can find out." | Home, personas | [external-accountant.png](alfrd/external-accountant.png) |
| Read-only for the owner | Founder: "You can see all of it and change none of it" | Home, personas | text only |

## Working patterns we share

| Pattern | Countersign today | Where it could adopt more |
| --- | --- | --- |
| Approval per item | Approve, Edit or Hold per case (`CaseView.tsx` Z1); Approve per receipt row plus Approve all (`ReceiptsTab.tsx`) | Split the queue into what needs judgement and what is ready ([#273](https://github.com/PersiaF04/countersign/issues/273)) |
| Evidence on each decision | Every figure opens its source row in the SourceDrawer; alerts have "Sources"; receipts have "Receipt attached" | Evidence chips on the sign-off card itself ([#275](https://github.com/PersiaF04/countersign/issues/275)); keep what each decision was signed on ([#278](https://github.com/PersiaF04/countersign/issues/278)) |
| Reason in one line | Verdict "Yes, only if ___" and alert detail, inside the case | One computed reason line on queue rows and the sign-off card ([#274](https://github.com/PersiaF04/countersign/issues/274)) |
| Asks instead of guessing | "What I can't tell" (E1), the one question for the client, receipt reads that say "needs a person" | Count those as **Needs you** on the desk ([#273](https://github.com/PersiaF04/countersign/issues/273)) |
| Nothing auto-posts | Nothing reaches a client before a reviewer countersigns; the figure checker blocks unsupported £ and dates | Name the consequence on the button ([#279](https://github.com/PersiaF04/countersign/issues/279)) and say what happened after ([#276](https://github.com/PersiaF04/countersign/issues/276)) |
| Read-only for the owner | The client's view (`ClientView.tsx`) shows signed answers and takes one reply | Already matches; no change |
| Where results surface | In the client's channel (WhatsApp, email via n8n) and the export note, not in a ledger | See "Where Countersign stays distinct" |

### Terminology

| State | Alfrd | Countersign today | Keep or adopt |
| --- | --- | --- | --- |
| Prepared, waiting for sign-off | Proposed | Needs review | Adopt **Ready to countersign** for cases with nothing open ([#273](https://github.com/PersiaF04/countersign/issues/273)) |
| Needs the reviewer's judgement | Needs you | "N cases need you", Spotted for you, Stop: check before replying | Adopt **Needs you** as the group name ([#273](https://github.com/PersiaF04/countersign/issues/273)) |
| The approve verb | Approve and post | Approve and save | **Countersign and send to {name}** ([#279](https://github.com/PersiaF04/countersign/issues/279)) |
| Done | Posted, "Posted with both documents attached" | Decided, toast "Approve: Saved #id" | Keep **Decided**; add the result line ([#276](https://github.com/PersiaF04/countersign/issues/276)) |
| Not sure | "It says when it is not sure" | What I can't tell, needs a person | Keep ours |
| The person signing | Finance lead, external accountant | Reviewer | Keep **reviewer**; the client is the client, by first name |

## Where Countersign stays distinct

Countersign is a countersign desk for an accountancy firm's review flow: a reviewer signs a checked answer to a client's question, and the channels carry it.
It is not a ledger plugin, and these Alfrd patterns do not fit:

- **Approve and post to the ledger.** Our output is a signed answer (and holds on payments), not a journal. We never write to Xero or QuickBooks.
- **Ledger as system of record.** For us the client's evidence is the source of truth and cases are rebuilt from it ([general-product.md](../prd/general-product.md)).
  The handbook asks us to build for clients outside Xero and QuickBooks, which already match bank lines and chase receipts in their own apps.
- **Learning from corrections.** Alfrd's Learning layer builds the company's judgement from confirmed treatments. Our money maths stays in code with explicit check parameters, and a reviewer's edit changes the words of one reply, never a future figure.
- **Ask it anything.** Alfrd lets the founder ask about cash directly. Our client sees only countersigned answers; nothing reaches them before sign-off.
- **The ontology layer** (counterparty, contract, project): we model only what a check needs.
- **The look.** Light ground, pastel card frames, window chrome, spreadsheet grid, isometric diagram, their typefaces and mark: none of it. Countersign keeps its dark ledger desk, its amber primary action and IBM Plex.

## Concrete changes (each filed as an issue, `owner:devin`)

- [#273](https://github.com/PersiaF04/countersign/issues/273) desk: split the queue into **Needs you** and **Ready to countersign**, with counts in code.
- [#274](https://github.com/PersiaF04/countersign/issues/274) desk: one computed reason line on every queue row and the sign-off card, checked by the figure checker.
- [#275](https://github.com/PersiaF04/countersign/issues/275) case: evidence chips beside Approve on the sign-off card, each opening the SourceDrawer.
- [#276](https://github.com/PersiaF04/countersign/issues/276) case: a result line after approval says who countersigned, how many sources went with it, and whether it was sent or only saved.
- [#278](https://github.com/PersiaF04/countersign/issues/278) decisions: store the figures and sources each decision was signed on (complements #212).
- [#279](https://github.com/PersiaF04/countersign/issues/279) copy: the sign-off button names its consequence ("Countersign and send to Maya").

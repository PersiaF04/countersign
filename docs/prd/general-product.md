# Countersign for any firm (post-hack PRD)

Persia, 2026-12-06: "generalise the app outside from the briefs". The hackathon build answers five questions
for one synthetic firm (Keane & Keith) from one data pack, with a Python module per client and the results
committed as static JSON. This PRD turns that into a product any UK accounting practice can set up and use,
and keeps the pack as a **sample firm** that anyone can open.

## Who and the one action
- **User:** a reviewer at a small UK practice (2-30 staff) who signs off client answers. **Buyer:** the practice owner.
- **One action:** the reviewer countersigns a checked answer to a client question. Nothing reaches a client before that.
- **Aha moment:** the first case built from *their own* uploaded files, with every figure opening its source row.

## What stays (the product's spine)
- Every figure is computed in code and carries its sources (file, row or page, excerpt). The model writes words only, and
  the figure checker blocks any £ or date in a draft that no computed figure supports.
- A person countersigns; channels (WhatsApp, Telegram, email) and n8n carry the signed answer the rest of the way.
- Phone-first desk, the six-step type scale, the tokens from #171 and #175.

## What changes
| Today (hack) | Product |
|---|---|
| Firm, reviewer and sign-off line hard-coded ("Fiona", "Keane & Keith") in about 25 files | `Firm` record: name, reviewers, sign-off line, channels, timezone. Every string comes from it |
| One Python module per client (`engine/clients/carter.py`) with file paths in code | Generic **checks** (cash forecast and deal, CIS, VAT, tax set-aside, receipts chase) that take a client's **evidence** and parameters |
| Evidence is the pack's folder tree | **Evidence store** per client: uploaded bank CSV/PDF, bills, spreadsheets, chat exports, emails, parsed into a normalised ledger (transactions, documents, messages), each row keeping its source |
| Six static JSON imports in `web/lib/cases.ts` | Cases read from a **case store** through one port (`CaseStore`), so adding a client or case needs no code |
| Pack names on the landing page and desk | Neutral product copy; the sample firm is labelled "Sample data" wherever it shows |

## Architecture
- **One source of truth per dataset:**
  - *Evidence* (the uploaded files and their parsed rows) is authoritative.
  - *Cases and figures are derived*: `engine run` rebuilds them from evidence plus check parameters, and app code never edits a figure.
  - A corrupt or new case view is a replay, not a repair. Check: delete the case store, rebuild it, and the snapshot of every `pence` value matches. (harness-memory, DDIA 2e ch 1)
- **Ports, not storage, in the domain:**
  - `CaseStore` (read cases, list by firm) and `EvidenceStore` (put file, list rows by client and kind) are interfaces.
  - Phase 1 ships file adapters; Phase 2 adds the Postgres and blob adapters behind the same tests.
  - Checks are pure functions: `(evidence rows, params) -> figures with sources`.
- **Versioned formats, changed in two steps:**
  - Case JSON and the client manifest carry `schemaVersion`.
  - A format change ships readers for both versions first and the writer second, so a rollback never meets data it can't read. (harness-memory, DDIA 2e ch 5)
- **Provenance is part of the row:** every parsed row stores file id, content hash, row or page, and excerpt. Re-uploading a file with the same hash is a no-op.
- **Tenancy:** every record carries `firmId`, and stores filter by it at the port, not in callers. Phase 2 adds row-level checks in the database too.
- **Diagrams:** update `docs/architecture` (C4 context and containers) in the PR that introduces each port.

## Phases
**Phase 1: no hard-coding, same static deploy (no new infrastructure).**
1. `firm.json` and a `Firm` type; web, engine and n8n read names and the sign-off line from it. A test fails if a
   reviewer or firm name from the pack appears outside `data/` and the sample firm's config.
2. Case manifest: the engine writes `web/public/data/cases/<id>.json` plus `index.json`; `CaseStore` (file adapter)
   replaces the six imports. Adding a JSON file adds a case.
3. Client manifest: `clients/<id>/client.json` lists the client's evidence files by kind and the checks to run with
   their parameters; `python -m engine run --client <dir>` replaces the per-client modules, one check at a time.
4. Sample firm: the pack becomes `samples/keane-keith/` (firm, clients, manifests), and `?firm=sample` or the
   "Try the sample firm" button shows it with a "Sample data" banner.

**Phase 2: a firm uses it with its own files** (needs Persia's decisions, below).
5. Storage adapter for `CaseStore` and the evidence store (Postgres plus object storage), with per-firm isolation.
6. Upload and parse: drop bank CSV (column mapping saved per bank), PDF statements, xlsx, WhatsApp exports; each
   parsed row keeps file, row or page, and excerpt; re-uploading the same file is idempotent (content hash).
7. Run checks on demand and on new evidence; the case shows "built from N files", plus what it could not read.
8. Reviewer sign-in and roles (reviewer, preparer), with an audit log of every decision.

**Onboarding (Phase 2, UI):** a checklist of four steps, one already ticked ("Firm created"):
- add a reviewer;
- add a client;
- upload a bank statement;
- open your first checked case (the aha moment).

It is skippable, every step is a real action, it sends `onboarding_step_completed` with the step id, and the last
step sends `activated` (harness-memory: onboarding checklist rule).

## Ownership (AGENTS-style lanes)
- **Devin (UI/UX):**
  - neutral copy on the landing page, desk, case and client screens;
  - the sample-firm banner and switch;
  - firm settings page;
  - onboarding checklist;
  - upload screen with column mapping;
  - "built from N files" and unreadable-file states;
  - empty states for a new firm.
- **Claude:**
  - `Firm` and `CaseStore` types and file adapter;
  - case and client manifests;
  - generic checks and the engine CLI;
  - evidence parsers;
  - storage adapter;
  - n8n parametrisation;
  - the no-hard-coded-names test.
- **Codex:** small, self-contained items only (renames, copy sweeps behind the names test).

## Decisions needed from Persia (Phase 2 only)
- Database and file storage provider. Proposal: Neon Postgres and Vercel Blob through the Vercel Marketplace,
  behind the ports above, so it can change later.
- Sign-in: email magic link or Google. Proposal: Clerk via the Marketplace.
- Whether real client data is in scope yet. Until it is, uploads stay synthetic and the product says so.

## Done for Phase 1
- No pack names outside `data/` and `samples/` (test).
- Adding a client is a manifest plus files, with no code change (an e2e test adds a fixture client).
- The sample firm still renders every current case with identical figures (snapshot of every `pence` value).

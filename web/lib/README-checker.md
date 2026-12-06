# Draft figure checker

`checkDraft(draft, deal)` (`figureCheck.ts`) rejects any £ amount or date in a drafted reply that does not match a computed figure in `deal.json`. `POST /api/draft` runs it on every draft (model, replay or human-edited).

`POST /api/decisions` runs it again on the signed `text` against that case's engine figures before forwarding to n8n. A text that fails is not forwarded: the decision is still saved with `text_dropped` and the response carries `textDropped` (for example `"£4,234.00 matches no checked figure"`). Signed text for an unknown case is refused with 404.

Dates it reads: ISO (`2026-12-09`), numeric (`09/12/2026`, `9/12/26`, with `/`, `.` or `-`), `9 Dec`, `9th December 2026`, `December 9th, 2026`, with or without a weekday. Numeric dates are always read as UK DD/MM, so `12/11/2026` is 12 November, never 11 December. A date with a year must equal a case date; one without a year must match a case date's day and month. Plain years (`2026`), ordinals (`3rd party`) and impossible numeric dates (`13/13/26`) are not dates.

Run the tests (Node 22+, no extra dependencies), from `web/`:

```
node --experimental-strip-types --test lib/figureCheck.test.ts
```

Add to `web/package.json` scripts once it exists:

```json
"test:checker": "node --experimental-strip-types --test lib/figureCheck.test.ts"
```

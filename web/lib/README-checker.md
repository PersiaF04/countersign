# Draft figure checker

`checkDraft(draft, deal)` (`figureCheck.ts`) rejects any £ amount or date in a drafted reply that does not match a computed figure in `deal.json`. `POST /api/draft` runs it on every draft (model, replay or human-edited).

`POST /api/decisions` runs it again on the signed `text` against that case's engine figures before forwarding to n8n. A text that fails is not forwarded: the decision is still saved with `text_dropped` and the response carries `textDropped` (for example `"£4,234.00 matches no checked figure"`). Signed text for an unknown case is refused with 404.

Run the tests (Node 22+, no extra dependencies), from `web/`:

```
node --experimental-strip-types --test lib/figureCheck.test.ts
```

Add to `web/package.json` scripts once it exists:

```json
"test:checker": "node --experimental-strip-types --test lib/figureCheck.test.ts"
```

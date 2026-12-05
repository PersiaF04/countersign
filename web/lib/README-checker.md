# Draft figure checker

`checkDraft(draft, deal)` (`figureCheck.ts`) rejects any £ amount or date in a drafted reply that does not match a computed figure in `deal.json`. `POST /api/draft` runs it on every draft (model, replay or human-edited).

Run the tests (Node 22+, no extra dependencies), from `web/`:

```
node --experimental-strip-types --test lib/figureCheck.test.ts
```

Add to `web/package.json` scripts once it exists:

```json
"test:checker": "node --experimental-strip-types --test lib/figureCheck.test.ts"
```

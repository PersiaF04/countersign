# Working agreement (hack: ALFRD Hackathon, submit 15:00 London, 5 Dec 2026)

- **Product spec:** `docs/PRD.md`. Build brief and issue order: `BRIEF.md`. Re-read the PRD acceptance list before each PR.
- **Money maths in code, never the model.** The model has narrow, checked jobs only (extract Steamline email fields, draft Fiona's reply, read a receipt). Every model output is validated against computed figures or source text.
- **Every figure keeps its source:** `{file, row|page|line|message_id}` relative to the pack, `samples/keane-keith/pack/` (client manifest evidence paths are relative to `samples/keane-keith/`). No figure on screen without a source link.
- **Contract first:** the engine writes `web/public/data/*.json` following `engine/CONTRACT.md`. The web app only reads that JSON (plus `/api/*` for decisions and model calls). Don't change the contract without updating CONTRACT.md in the same PR.
- **Honesty:** never present a mock as working. Anything mocked is labelled in the UI and in README "What is mocked". Messages go only to team-controlled test recipients. Synthetic data only. No secrets in the repo (use Vercel env vars).
- **Small PRs** (50–150 lines, never over 200 excluding data/generated files), Conventional Commits, tests with every engine change (`python -m pytest engine/tests`, standard library + pytest only).
- **Known-answer tests must stay green:** 30 Nov Thameside balance £20,779.62; Pilgrim £2,217.20 = LCR-1218 + LCR-1224 + LCR-1231; Bluebell BCI-5549 £4,324.00; Bluebell PDF+XML counted once; card purchases not double counted.
- **Keep the README standard and `docs/architecture/architecture.yaml` up to date**; add to them, never replace them. Credit "Keane & Keith synthetic data, Alfrd" (CC BY 4.0); `samples/keane-keith/pack/starter` is MIT.
- Windows contributors: LF line endings (`.gitattributes`); check `git diff --stat` before pushing.

## Two swarms, one repo (Claude and Devin)

Claude's agents and Devin's lanes work in parallel. They clashed when two lanes edited the same file at once, when both defined the same data shape (two `firm.json` schemas, #246 vs #250), and when a lane was re-steered mid-flight (#308 closed for #318). These rules prevent that.

- **Ownership by path:**

  | Owner | Paths |
  |---|---|
  | Claude | `engine/`, `n8n/`, `samples/`, `web/app/api/`, `web/lib/` (types, stores, checker), `engine/CONTRACT.md`, `.github/` |
  | Devin | `web/components/`, `web/app/**/page.tsx` and layouts, CSS, `web/e2e/` UI specs |

  To change the other side, ask on the hub or file an issue for its owner. Don't edit it in your own PR.
- **Contract before consumer:** a new field or shape lands first as a small PR by the owner of `engine/CONTRACT.md` or `web/lib` types, with a fixture. The UI lane starts after that merges. Neither side invents a schema the other already owns.
- **One lane per hot file:** before starting, run `gh pr list --state open --json number,files` and check that no open PR touches your files. If one does, stack on it or wait. The `overlap` check comments on any PR that shares files with another open PR. Today's hot files are `web/components/ReviewQueue.tsx`, `web/lib/cases.ts`, `web/lib/desk.ts`, `engine/evidence.py`, `engine/run.py` and `n8n/build.mjs`.
- **Claim in one line:** start each lane with an issue comment: `claim: <lane> <files>`. Release it when the PR merges or closes.
- **Don't re-steer a lane that's in flight.** New direction becomes a new issue, queued after the open PR merges.
- **One merger per PR:** whoever opened a PR merges it. Nobody else merges it, and nobody re-opens its fix as another PR.
- **Merge after review:** post `review`, wait for Devin Review on the exact head, fix the real findings, then merge. The second PR to merge rebases on the first.

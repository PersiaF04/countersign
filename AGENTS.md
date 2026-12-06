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

# Slop checklist and the automated checker

## What the research allows us to say (report 4, report 1)

- There is **no validated "AI design detector"**. Convergence is real (a 2026 benchmark of 120 interfaces from
  five tools found narrow variation in layout and appearance; about 25% of stated design rationale was not
  implemented), but no study gives a visual signature users reliably recognise.
- **Hard gates belong to standards** (WCAG contrast, reflow, target size, motion). They are objective and
  externally grounded.
- **Design metrics are diagnostics, not beauty scores.** Aalto Interface Metrics measures colour, grid,
  whitespace and complexity as comparisons; first-impression models explain only about half of aesthetic
  appeal; preferences differ across groups (40,000 participants, 2.4 M ratings). So thresholds below are
  proposed policies that WARN, never universal truths.
- **The slop is the bundle, not the component.** A centred hero, Inter, a gradient or three cards can each be
  right. The tell is the unexamined combination (report 1). Hence the cluster rule.
- **Banning one bundle makes models fall back to the next.** Ban purple SaaS and you get "warm editorial"
  (cream, serif display, mono eyebrows, terracotta: Anthropic's own site); ban that and you get dark glow. So
  there are three clusters, and the real defence is divergence (`workflow.md` step 2, `diverge.mjs`), not a
  longer ban list.

## The checks

`node <skill>/scripts/slop-check.mjs <page.html | url> --shots <dir>` renders the page in headless Chrome at
1440x900, 390x844, 320x720 and with reduced motion, and reports each check.

| Check id | What it measures | Level | Basis |
|---|---|---|---|
| `contrast` | Every visible text node's colour against its composited background (alpha and gradient stops included); 4.5:1, or 3:1 at 24px+ / 18.66px+ bold | FAIL | **Standard**: WCAG 1.4.3 |
| `contrast-review` | Text over CSS background images, over `<img>`/`<video>`/`<canvas>` elements it overlaps (when nothing opaque sits between), or gradient-clipped text: none can be measured from CSS | REVIEW | Standard, needs eyes |
| `reflow-320` | Horizontal scroll at 320 CSS px, with the widest offenders | FAIL | **Standard**: WCAG 1.4.10 |
| `reduced-motion` | Infinite or >5 s animations still running under `prefers-reduced-motion: reduce`; WARN if the page animates with no reduced-motion rule | FAIL / WARN | **Standard**: WCAG 2.2.2 (A), 2.3.3 (AAA) via technique C39 |
| `target-size` | Non-inline links and controls under 24x24 px at 390 wide | WARN | **Standard** WCAG 2.5.8, but its spacing exceptions need a human |
| `font-load` | Faces that failed to load, or families declared without @font-face | WARN | Evidence (the page does not render as designed) |
| `default-fonts` | 60%+ of text in a system default (Arial, Helvetica, system-ui, Times...) | WARN, tell | Heuristic |
| `one-overused-font` | One of Inter, Roboto, Open Sans, Poppins, Montserrat, Lato, Space Grotesk, DM Sans, Plus Jakarta Sans, Geist, Nunito, Manrope carries 80%+ of text, headings included | WARN, tell | Heuristic (Anthropic names "Inter everywhere"; Linear shows Inter can be deliberate) |
| `font-count` | More than 3 families carry text | WARN | Heuristic |
| `tailwind-defaults` | 3+ used colours within ΔE(OKLab) 0.6 of Tailwind's 242 v3/v4 default swatches, or 2+ plus a default Tailwind shadow | WARN, tell | Heuristic (the default-scaffold look) |
| `purple-gradient` | A gradient (on 1%+ of the viewport, or on text) with a violet stop (OKLCH H 265-335, C > 0.08) and 2+ cool/pink stops | WARN, tell | Heuristic (Anthropic: "purple gradients on white") |
| `gradient-text` | `background-clip: text` gradients | WARN, tell | Heuristic (practitioner critique) |
| `violet-accent` | The main solid accent is violet/indigo (H 270-320, C 0.1+) | WARN, tell | Heuristic |
| `emoji-icons` | 2+ emoji used as icons or bullets | WARN, tell | Heuristic (NN/g: icons need a shared convention and labels) |
| `glass-cards` | 2+ backdrop-blurred translucent surfaces that are not fixed/sticky overlays | WARN, tell | Heuristic |
| `hero-3-cards` | A centred h1 plus a row of exactly three same-width, same-structure cards with headings | WARN, tell | Heuristic (the default SaaS scaffold) |
| `card-repetition` | 3+ rows of same-shaped cards | WARN, tell | Heuristic |
| `type-scale` | More than 10 distinct sizes, or under 70% of sizes within 2.5% of one modular scale (ratio 1.125-1.62) | WARN | Heuristic policy (report 4: flag undeclared sizes) |
| `hierarchy` | h1 less than 2x the body size | WARN | Heuristic |
| `spacing-grid` | Over 15% of padding/margin/gap values miss a 4px grid by more than 1px | WARN | Heuristic policy, exactly report 4's proposal |
| `colour-count` | More than 6 chromatic hue families in real use | WARN | Heuristic policy (report 4: 4-6 core roles plus neutrals) |
| `transition-all` | More than 3 elements with `transition: all` | WARN | Practitioner guidance (Vercel) |
| `ai-copy` | The taste skill's `copy-lint.mjs` FAILs (ban words, stock phrases, residue, tics); its WARNs as WARN. Fallback: a 21-pattern list | FAIL / WARN, tell | House rule (consistent with the taste gate); research says lint for vagueness, not "human-ness" |
| `cream-ground` | Dominant ground is a warm off-white: OKLCH L > 0.93, C 0.008-0.06, H 40-110 | WARN, tell | Heuristic |
| `serif-display` | Headings (h1-h3, 28px+) are mostly a serif | WARN, tell | Heuristic (only a tell in company; a serif alone is fine) |
| `mono-labels` | 3+ small (15px or less) monospace labels or eyebrows outside code, tables and data | WARN, tell | Heuristic |
| `warm-accent` | A chromatic accent in orange / terracotta (H 20-65, C 0.1+) | WARN, tell | Heuristic |
| `accent-word` | A heading word or line set apart by italic, colour, another face or gradient | WARN, tell | Practitioner critique: Anthropic's frontend skill warns against changing one headline word's weight, style or colour (report 1) |
| `tracked-eyebrows` | 3+ small tracked all-caps labels | WARN, tell | Practitioner critique: "tracked all-caps labels" (report 1) |
| `dark-ground` | Dominant ground near-black (L < 0.25) | WARN, tell | Heuristic; key of the dark-glow cluster |
| `glow` | 2+ coloured glows (box or text shadows, blur 16px+, chroma 0.08+) on a dark page | WARN, tell | Report 1: "cyan-on-dark, glow borders" |
| `neon-accent` | A light, saturated cyan/blue/violet accent (L > 0.68, C 0.12+, H 180-330) on a dark page | WARN, tell | Report 1 (same source) |
| `raw-json` | The page (and, for a URL target, a made-up route) is served as JSON or its visible text parses as JSON | WARN | Hack UI/UX playbook: no dead ends (Pretext's stale links returned raw JSON) |
| `primary-buttons` | 2+ filled buttons sharing the most chromatic fill in the first 1440x900 viewport | WARN | Playbook: one primary action per screen; heuristic (tabs or a filled nav button can trip it) |
| `console-errors` | `console.error` or uncaught errors while the page loads (favicon 404 ignored) | WARN | Playbook pre-demo checklist: console clean on the judge path |
| `overlay-cover` | Visible text whose centre is under a fixed/absolute layer that does not contain it, at 1440x900 and 1280x720 on load | WARN | Playbook: nothing covers the content. Panels opened later are not tried; open them by hand |
| `cluster-saas-default` | 3+ of: default-fonts, one-overused-font, tailwind-defaults, purple-gradient, gradient-text, violet-accent, emoji-icons, glass-cards, hero-3-cards, card-repetition, ai-copy | FAIL | House rule from report 1: "the bundle is the tell" |
| `cluster-warm-editorial` | 3+ of: cream-ground, serif-display, mono-labels, warm-accent, accent-word, tracked-eyebrows | FAIL | House rule. The "tasteful AI" fallback, and Anthropic's own look. Evidence it is emerging: Impeccable's catalogue says the tells moved "from purple gradients toward beige editorial layouts" (report 1) |
| `cluster-dark-glow` | dark-ground plus 2+ of: glow, neon-accent, glass-cards, gradient-text, one-overused-font, purple-gradient | FAIL | House rule. The Linear-imitation look (report 1 names cyan-on-dark and glow borders); Linear itself is the counterexample of doing dark deliberately |

**Considered and not added as tells:** bento grids (report 1: no evidence a bento is a tell by itself; it can make
real content differences legible) and "brutalist mono everything" (no source in the research; watch for it and
add it when there is evidence). The clusters live in `scripts/lib/analyze.mjs` (`CLUSTERS`) so new
generations of defaults can be added as they appear.

**Exit:** `RESULT: PASS` (exit 0) when nothing FAILs; WARNs and REVIEWs are listed for you to fix or justify.
`RESULT: FAIL` (exit 1). Exit 2 means it could not run (no browser, bad path).

UX and accessibility checks (`scripts/lib/ux-checks.mjs`; research: harmony#1355/#1360, playbook section 6):

| Check id | What it measures | Level | Basis |
|---|---|---|---|
| `generic-names` | Links, buttons and fields with no accessible name, `<img>` without `alt`, no `<html lang>` (FAIL); "Click here", "Read more", "Submit", `alt="image"` or a filename, "Field 1" labels, placeholder-only fields (WARN) | FAIL / WARN | **Standard** WCAG 1.1.1, 2.4.4, 3.1.1, 4.1.2 for the FAIL part; 541 such issues in 300 model-built UIs (CHI 2026) |
| `axe` | axe-core 4.14.0 with `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa` on load, then on a fresh page after clicking each of up to 6 `aria-haspopup` / `aria-expanded="false"` / `popovertarget` / `commandfor` triggers (axe sees only the current state; its 2.2 rules are off without the tag). `--no-axe` skips | FAIL; `axe-review` REVIEW for `incomplete` | **Standard** |
| `focus-visible` | Tabs through up to 15 stops; WARN when the focused style (outline, shadow, border, background, colour) equals the resting style, or the element sits under a fixed/sticky layer | WARN | **Standard** WCAG 2.4.7, 2.4.11; needs eyes for 3:1 |
| `motion-tokens` | Readable CSS transitions: over 500 ms (toast, drawer, sheet, modal exempt), `linear` UI easing, more than 4 durations or 3 easings, `:hover` transforms outside `@media (hover: hover)` | WARN | Practitioner standards (Kowalski, M3 tokens); `motion-imagery.md` |
| `state-copy` | "Something went wrong", "Oops", "Invalid input", "Are you sure", "No data", invented ETAs ("ready in 10 seconds"); empty or error states with no button or link within two levels | WARN | GOV.UK errors, Shopify empty states, Apple alerts; `copy-voice.md` |
| `button-case` | Title Case multi-word buttons, or more than one case system across buttons | WARN | Material 3 style guide (sentence case) |
| `spacing-set` | Over 15% of spacing values between 2 and 96 px off 0 4 8 12 16 24 32 40 48 64 96 (±1 px) | WARN | Heuristic policy (Radix spacing; Tailwind v4 multipliers 0 1 2 3 4 6 8 10 12 16) |
| `fake-progress` | A short progress-looking "NN%" with no `role=progressbar` + `aria-valuenow` (or `<progress value>`), or one that stays the same for ~3 s while a spinner runs | WARN | Playbook AI-product patterns; `ai-product.md` |

**Waivers:** an intentional choice is fine when it has a reason. `--allow one-overused-font="Inter Display is
the brand face, see DESIGN.md"` marks it ALLOWED and removes it from the cluster count. Standards cannot be
allowed. Put every waiver in your report.

## What it reuses and what it does not

- Reuses `design-taste-frontend/scripts/copy-lint.mjs` for copy (found next to this skill, in
  `~/.claude/skills`, `~/.agents/skills`, `~/.codex/skills`, or `$TASTE_SKILL_DIR`).
- Does not duplicate the taste gate's layout checks (one section per screen, equal edges, sections,
  photographs, nav, forms, focus walk, perf). When building with the taste skill, run its `gate.mjs` as well:
  `slop-check` adds the default-fingerprint tells, type-scale and spacing-grid metrics, colour count and the
  reduced-motion runtime test that the taste checker does not make.
- Not covered by either: full keyboard journeys (the checker walks only 15 Tab stops and opens only
  trigger-style menus and dialogs; error states behind a form submit need a manual axe run), screen-reader
  names in context, 200% zoom, APCA, real task success, field performance.

## The manual checklist (before "done")

- [ ] Real material gathered and credited (data source, licensed photographs, real or real-looking product UI); creative brief written.
- [ ] Three directions were rendered, `diverge.mjs` passed, each passed the pairwise critique (`pair.mjs`), and Persia picked one (or the fallback pick is reported).
- [ ] The brief, concept, chosen direction and its references are written in `DESIGN.md`, with borrow / do-not-copy lines.
- [ ] The critique names the concept and the one distinctive move, and scores `idea` 3+ (0 blocks done).
- [ ] Every token traces to the concept (type, colour, space, radius, motion); no framework default left.
- [ ] The first screen shows the real thing: the product, its output, the work, the place.
- [ ] Unequal content has unequal weight; cards only where they group something.
- [ ] One icon family (or none), labelled where ambiguous; no emoji as icons.
- [ ] Every claim is true and specific; no invented customers, numbers or quotes.
- [ ] Hover, focus-visible, active, disabled, loading, empty and error states exist.
- [ ] The accessibility and state rules (SKILL.md step 5) were in the build prompt; every line of `DESIGN.md` "Requirements implemented" is ticked against the running app.
- [ ] Reduced motion designed; nothing hidden without JS; no autoplay over 5 s without a pause.
- [ ] `slop-check` PASS; every WARN fixed or justified; screenshots critiqued (`critique-rubric.md`).
- [ ] Looked at 1440, 768, 390 and 320 yourself.
- [ ] The previous project's ground, accent, display face and layout are listed as anti-references and all four changed.
- [ ] For anything a stranger uses: first-run states built (`workflow.md` step 5) and the 10-second test passed with a fresh subagent (step 6). Blocking.

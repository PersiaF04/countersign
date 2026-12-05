# Screenshot critique (VLM rubric)

Use after `slop-check --shots <dir>`: look at `desktop-1440.png`, `desktop-1440-full.jpg`, `mobile-390.png`,
`mobile-390-full.jpg` beside the 2-3 reference screenshots from `library/cards/` (or the Figma
`get_screenshot`). You, the agent, are the vision model: read the images with your file-reading tool.

## Pairwise first: would a designer pick this over the reference?

A checklist cannot see an idea, and a lone score drifts toward "looks fine". So the critique that decides
is **pairwise against strong references** (research2 report 4: human paired preference as the decider,
models as a fallible second opinion; NN/g: show 2-3 designs, randomise order, ask why).

1. `node <skill>/scripts/pair.mjs <direction.html> --out .web-design/pairs` renders the direction beside
   its two references (its own declared ones, else the two closest current ones) as a blind A/B/C sheet,
   twice, in opposite orders. The key is in `<name>-pair.json`; open it after judging.
2. For each sheet answer, with a visible element as the reason: which would a senior designer pick for
   this brief; which could belong to another product unchanged; which has an idea you can name.
3. **Pass** = on both orders the direction is plausibly picked over at least one reference, for its idea
   or its material, and it is not the substitutable one. **Fail** = rework the idea or the material, not
   the palette. Two failed rounds: kill the direction and make a new concept (`art-direction.md`).
4. Write the verdicts in `DESIGN.md` ("Critique notes"). When Persia or a designer disagrees, their
   verdict wins and is recorded for calibration.

Then score the rubric below on the winner's weak spots.

## Why it is shaped this way [source: report 4]

- VLM judges are fallible: on AUV-Bench the best model reached only 24.7% exact diagnosis chains; models
  often sense a defect but misplace it or misname its principle. Brightness, padding and overlays can move
  judge scores. Designer agreement itself is modest (UICrit Fleiss' kappa 0.30).
- Region-grounded critique works better: UICrit ties every critique to a box; similar examples beat random
  ones. So every low score must point at a place and a cause.
- Self-revision helps some models and not others (Design2Code), so fix one issue at a time and re-render.
- Therefore: the critique **creates warnings and fixes, never a pass.** Only standards, reproducible tests
  and Persia's review approve a design. Never write "looks great" as a result.

## The prompt (use it verbatim, fill the brackets)

```
You are a senior web designer reviewing a rendered page against its brief and references.
Brief: [one line: what, for whom, the one action]. Concept: [one sentence]. Site type: [type].
References: [ids], and what was borrowed from each: [borrow lines from DESIGN.md].
Images: (1) desktop first screen, (2) desktop full page, (3) mobile first screen, (4) mobile full page,
(5..) reference screenshots.

Score each dimension 0-4 using the anchors. For every score below 3, give: the visible evidence, where it is
(section name or approximate x,y box in the screenshot, and a CSS selector if you can infer it), severity
(high/medium/low), one minimal fix, your confidence (high/medium/low) and the label model-hypothesis.
Answer "Unknown" for anything the images cannot settle, rather than guess.
Do not propose new colours, cards or sections unless the fix needs them. Do not rewrite unaffected parts.

First, before any score, answer two questions in one line each:
  CONCEPT: what is the idea of this page, in one sentence, as you can SEE it (not as the brief claims)?
  DISTINCTIVE MOVE: what is the one element a visitor would remember: a signature element, an unexpected
  type choice, a layout, or imagery that could only belong to this product? Point at it (x,y box).
If you cannot name a visible concept or a distinctive move, write "none": the page is basic.

Dimensions: idea (0 when there is no visible concept or distinctive move; 4 when one move carries the
page and could not be swapped onto another product), hierarchy, typography, spacing-and-alignment,
colour-roles, imagery, density, distinctiveness (would this page be mistaken for a template, for Anthropic's
site, for a Linear clone, or for any other product in its category?), concept-fit (does every major choice
trace to the concept?), reference-fit (are the borrowed properties visible, and is nothing copied?), mobile.

Then list the three highest-impact fixes in order. End with: "Generic tells seen:" and name any of: default
font everywhere, purple/blue gradient, centred hero + three identical cards, emoji icons, glass cards,
gradient text, stock-looking imagery, vague hero copy, fake proof (logos, numbers, quotes), cream ground +
serif display + mono eyebrows + terracotta (the warm-editorial look), near-black + glow + neon accent.
```

## Finding labels, Unknown, and the journey pass [source: harmony#1360 research, report 7]

- **Label every finding:** `reproduced` (a deterministic check or a browser assertion shows it),
  `model-hypothesis` (a VLM or agent thinks so) or `observed-with-person` (a real person hit it). Only
  `reproduced` and `observed-with-person` block; a hypothesis gets a fix tried and a re-check, never a veto
  or an approval on its own.
- **`Unknown` is an allowed answer** for any dimension or question the screenshots can't settle; it beats a
  guess [source: Anthropic, demystifying evals]. A finding with no location (screen, state, crop or
  selector) is dropped.
- **One journey pass:** single-screen critique misses cross-screen problems (synthetic heuristic review
  found 3 of 6 cross-screen issues against experts' 5 of 6, arXiv 2507.02306). For an app, give a fresh
  session the ordered screenshots of the main journey (entry, input, working state, result, error, back)
  and ask only: does a noun change name between screens, does a result get lost, is there a dead end or no
  way back, does a state appear that the previous screen didn't promise?
- **Beauty never offsets a blocker.** Attractive pages are rated more usable than they are (the
  aesthetic-usability effect [source: NN/g]), so a high typography or imagery score can't lift a usability
  or accessibility FAIL; score them independently and report the blocker first.

## Anchors (0-4) [opinion: proposed operating scale, not a published one]

| Score | Meaning |
|---|---|
| 0 | Broken or unusable: overlap, cut text, missing content, unreadable |
| 1 | A conspicuous flaw a visitor would notice at once |
| 2 | Mixed: works, but generic or inconsistent |
| 3 | Coherent and polished for this brief |
| 4 | Unusually successful: specific to this product, memorable, nothing to remove |

**Done bar** [house rule]: no dimension below 3, distinctiveness and concept-fit at 3 or more, no generic tell
left unexplained. **`idea` at 0 is a blocking warning: the page is "basic" and is not done** until the
concept is visible and one distinctive move exists, whatever the other scores and the checker say. (The
checker cannot see an idea; `diverge.mjs` only checks that one was declared in the `design-concept` and
`design-signature` metas. The critique checks that it is actually on the screen.) Fix the top issue, re-shoot, re-score only what changed; three rounds at most, then report
what remains.

## Example: round 3 (the v3 tide directions)

- D1's first composition (headline left, phone mockup over a photo right) was judged the app-landing
  template on sight and killed; the concept was rebuilt as the lock screen at viewport scale.
- Real data exposed a wrong product rule (08:00 at +0.3 m was a swim, 16:00 at +0.6 m "too shallow"); the
  rule and the copy changed. Real material does design work that styling cannot.
- Pairwise: D2 loses to Chems.Studio on photographic craft (found photos versus an art-directed shoot):
  a real limit of found assets, reported, not hidden.

## Example (the first sample page, round 1)

Note: that first sample (cream, Newsreader, mono labels, buoy orange) later failed the warm-editorial
cluster. Persia read it as "looks like the Claude website". Its critique scored it 3 on distinctiveness, which
shows why the cluster check and the divergence step exist: a model judges its own default as tasteful.


- spacing-and-alignment 2: "the tide curve stops at about 80% of the chart width (almanac card, x 1130-1230,
  y 380-460); stroke-dasharray 700 is shorter than the path. Fix: `pathLength="1"` and dasharray 1. High
  confidence."
- mobile 2: "the almanac card sits narrow and off-centre at 390 (x 57-290); the `<figure>` keeps the UA
  40px margins. Fix: `figure { margin: 0 }`. High confidence."
- typography 3, distinctiveness 3, concept-fit 4. Both fixes applied; round 2 scored 3+ throughout.

## Calibration

When Persia disagrees with a critique, save the page, the score and his verdict in the project's
`DESIGN.md` under "Critique notes". Report 4 suggests a 20-30 page calibration set per product category before
trusting a judge's ranking; until then, treat scores as prompts for attention.

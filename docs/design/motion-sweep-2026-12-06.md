# Motion sweep — 6 Dec 2026

Each page was recorded cold with Playwright `recordVideo` at 390×844 and 1440×900, and checked again at 360
for horizontal scroll. Every recording runs through all entrance animations, a scroll to the bottom and
back, and the page's main interaction. The production build (`next start`) was tested at `main`
`f4a3967`, which already includes #180.
Clips are in [`motion-sweep-2026-12-06/`](motion-sweep-2026-12-06/). Each is a short H.264 mp4 under 400 KB.

What was measured on every page, in the page through `page.evaluate`:

- **CLS:** a `PerformanceObserver({ type: "layout-shift", buffered: true })` collects every shift. Shifts with
  `hadRecentInput` are dropped, and the threshold is **0.05**.
- **Element boxes over time:** the first `h1` is sampled every animation frame. When a shift entry fired, its
  `sources` previous and current rects were recorded too.
- **Font swap:** `document.fonts` `loadingdone` times, cross-checked against the shift timeline.
- **Focus under sticky bars:** after each Tab and Shift+Tab press, the focused element's rect is compared
  with every `position: fixed|sticky` bar.
- **Phone bar:** horizontal overflow at 360 and 390, any text under 12 px, and interactive targets under
  44 px at 390. Inline links in running text are excluded.
- **Animations left half-done:** elements still at opacity between 0 and 0.99 after everything settled, and
  `.m-reveal` / `.m-stagger` elements never marked `data-shown`.

## Summary

| Page | CLS 390 | CLS 1440 | h-scroll 360/390 | < 12 px | Focus under bar | < 44 px targets (390) |
|---|---|---|---|---|---|---|
| `/desk` | 0 | 0 | 0 / 0 | none | none | none |
| `/cases/larkhall-deal-check` | 0.012 | 0.004 | 0 / 0 | none | **7 controls** (M1) | **Note actions 30×44** (M2) |
| `/client/larkhall` | 0 | 0 | 0 / 0 | none | none | none |
| `/` | 0.001 | 0.009 | 0 / 0 | none | none | 2 CTAs, 32 px (C2) |
| `/product` | 0.001 | 0 | 0 / 0 | none | none | 2 CTAs, 32 px (C2) |
| `/channels` | 0 | 0 | 0 / 0 | none | none | 2 (C4) |
| `/automations` | — | — | — | — | — | **404** (C5) |

No page is over CLS 0.05 on current `main`. Before #180 merged, `/` measured 0.161 at 390 and 0.121 at
1440, and `/product` measured 0.138 at 390 and 0.121 at 1440. The hero was the cause (see C1). Font swap
caused no shift on any page: the `next/font` metric fallbacks hold, and no shift lined up with a
`loadingdone` time.

## My pages — /desk, /cases/*, /client/*

### M1. Tabbing puts controls under the phone sign-off bar and top bar (`/cases/*`, below lg) — fixed in #190

At 390, the browser scrolled each focused control only to the viewport edge. Controls landed under the fixed
sign-off bar (key-figure tiles 26–61 px under it, the roast-loss slider fully under, the AgentRun summary)
and, when tabbing back, under the sticky workspace bar. Before #190, the 360 sweep found 16 covered controls
on the Larkhall case and 8 on the Carter case.
Fix: `scroll-padding-top` / `scroll-padding-bottom` on `html:has(.ws-topbar)` / `html:has(.signoff-bar)`
below lg. Test: `e2e/case-focus-clear.spec.ts`. Principle: **Sticky headers** (sticky bars must not cost the
content under them) and WCAG 2.4.11 Focus Not Obscured.
Clip: [`cases-focus-before-after-390.mp4`](motion-sweep-2026-12-06/cases-focus-before-after-390.mp4)

![focus before/after](motion-sweep-2026-12-06/focus-before-after.webp)

### M2. Note actions: small targets, and the copy status shoves the case down (`/cases/*`) — fixed in #192

The "…" trigger is 30×44 px and its menu items are about 36 px tall. The `Copy failed: use Download .md`
status renders in flow beside the trigger, so the header row wraps. That moves the trigger 11.6 px and the
case tabs and everything below them 23 px. Before #176, the header also pushed the trigger 39 px sideways
on a plain "Copied".
Fix: `min-w-11` on the trigger, `min-h-11` on the menu items, and the status floated under the trigger with
`absolute`. Test: `e2e/note-actions-stable.spec.ts`. Principle: **Object constancy**, plus the 44 px bar.
Clip: [`cases-note-actions-before-after-390.mp4`](motion-sweep-2026-12-06/cases-note-actions-before-after-390.mp4)

![note actions before/after](motion-sweep-2026-12-06/note-before-after.webp)

### M3. Undo toast stack jumps 52 px when the stack changes (`/cases/*`) — observed, below threshold

During approve → Undo → approve, the toast stack changes from two toasts to one. The stack container
shrinks from 114 to 62 px, and the remaining "Approve queued" toast's box moves 52 px in one frame (CLS 0.012
at 390, 0.004 at 1440). The toast stays clear of the sign-off bar: at 390 the toast is at 702–764 px and the
bar at 783–844 px. This is not fixed because it is under 0.05. It is a candidate for a FLIP or height
transition (**Object constancy**).
The scenario switch (30 / 60 / 90 days and the roast slider) caused no shift.

### Clean

- `/desk`: CLS 0 at both sizes, nothing under a bar, all targets ≥ 44 px. Clips:
  [`desk-390.mp4`](motion-sweep-2026-12-06/desk-390.mp4), [`desk-1440.mp4`](motion-sweep-2026-12-06/desk-1440.mp4)
- `/cases/larkhall-deal-check` full run (load, scroll, scenario switch, approve → undo → approve, Draft
  reply, Evidence open): [`cases-larkhall-deal-check-390.mp4`](motion-sweep-2026-12-06/cases-larkhall-deal-check-390.mp4),
  [`cases-larkhall-deal-check-1440.mp4`](motion-sweep-2026-12-06/cases-larkhall-deal-check-1440.mp4).
  The one element at opacity 0.12 is a CashChart band rect. It is intentional, and CashChart belongs to another lane.
- `/client/larkhall`: CLS 0, including the "Reply in writing" disclosure and send. Clips:
  [`client-larkhall-390.mp4`](motion-sweep-2026-12-06/client-larkhall-390.mp4),
  [`client-larkhall-1440.mp4`](motion-sweep-2026-12-06/client-larkhall-1440.mp4)

## Claude's pages — /, /product, /channels, /automations (not fixed here)

### C1. Landing hero: one-frame 11 px jump at 1440 during the agent-run replay (`/`, `/product`)

#180 removed the hero slide (CLS dropped from 0.121 to 0.009). At about 1.67 s, one frame remains where the
hero copy moves up 10 px and the agent-run steps move up 21 px. Both move back 16 ms later (h1 y
308 → 297 → 308; two shift entries of 0.0045). The timing matches a step's count-up remounting. It is under
0.05 and `hero-stable.spec.ts` misses it, because the test samples every 500 ms. Suggest sampling per
frame (`requestAnimationFrame`) in that test.
Clips: [`home-1440.mp4`](motion-sweep-2026-12-06/home-1440.mp4), [`product-1440.mp4`](motion-sweep-2026-12-06/product-1440.mp4)

### C2. Hero CTAs are 32 px tall at 390 (`/`, `/product`)

"Open the review desk" is 177×32 px and "See how a case flows" is 173×32 px, both under the 44 px phone bar.
Clips: [`home-390.mp4`](motion-sweep-2026-12-06/home-390.mp4), [`product-390.mp4`](motion-sweep-2026-12-06/product-390.mp4)

### C3. "Reviewer sign-off" step settles at opacity 0.40 (`/`, `/product`, 1440)

When the replay finishes, the last step "Reviewer sign-off — Waiting for reviewer" stays at 40% opacity. This
looks intentional (it is pending), but it reads as an animation that didn't finish. A pending tag or label
would say it more clearly than opacity (**Signifiers**).

### C4. Channels targets under 44 px at 390 (`/channels`)

"Open in Telegram" is 151×32 px and "Replay" is 57×28 px. CLS is 0, and the replay animation causes no shift.
Clips: [`channels-390.mp4`](motion-sweep-2026-12-06/channels-390.mp4), [`channels-1440.mp4`](motion-sweep-2026-12-06/channels-1440.mp4)

### C5. `/automations` returns 404

No route exists, so there was nothing to sweep. The clips show the 404 page:
[`automations-390.mp4`](motion-sweep-2026-12-06/automations-390.mp4),
[`automations-1440.mp4`](motion-sweep-2026-12-06/automations-1440.mp4)

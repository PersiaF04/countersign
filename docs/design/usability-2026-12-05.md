# Usability pass — 5 Dec 2026

Reviewed as a reviewer would use it, in a real browser (Playwright/Chromium) against the
production build: 1440×900 and 390×844. Screenshots in `usability-2026-12-05/`.

## Task tests

| Task | Clicks | Time | Result |
|---|---|---|---|
| Find the case with money held, approve it | 2 | 2.2 s | Pass — held row is first in the queue, Approve visible without scrolling |
| Open Hughes, see what you'd tell the client | 2 | 0.7 s | Pass — Open → case page → "Draft reply to Sam" in order |
| Hold a payment, then undo | 1 | 2.0 s | **Fail — no undo offered** (F1) |
| Get to the client's phone view | 1 | 0.6 s | Pass — "Maya's view" link in the case tabs |
| Approve from mid-page on phone | 1 | 0.9 s | Pass — sticky sign-off bar stays reachable |

## 10-second test

- `/` first viewport (`d1-queue-first-viewport.png`): reads instantly as "a queue of
  client cases that need me". The count line "3 cases need you · £5,305.29 at risk" does
  the job. Next action is obvious: Open.
- Case page first viewport (`d2-case-first-viewport.png`): question as H1, verdict in
  green, red STOP banner, one yellow Approve. Clear what to do next.

## Heuristics (docs/design/standard)

- Fonts: 7 sizes in use (10, 11, 12, 13, 14, 16, 20 px) — 10, 11 and 13 are off the
  six-step scale. (F3)
- Borders: 14 of 130 elements carry a border on `/` — light, fine.
- Mono: 10 elements on `/`, confined to figures — OK.
- Phone: case page is 3,582 px (down from ~7,700), zero horizontal overflow, sticky bar
  works. No console errors on either viewport.

## Findings (ranked)

- **F1 — "Keep payment held" bypasses the undo queue.** The alert's red action calls the
  decision API directly; Approve/Edit/Hold go through the 5-second undo. Same risk, no
  forgiveness. *Principle: forgiving actions.*
- **F2 — Section codes still render as badges on cards.** R1, B1, B3, C2, Z1, Z2 plus
  the "held · A0" pill — the sidebar codes are gone but the cards kept theirs.
  Recognition-over-recall: they mean nothing to the reviewer.
- **F3 — Off-scale font sizes.** 10/11/13 px stragglers, mostly mono labels.
- **F4 — Queue "Open" is a ghost link.** Quiet is right, but a borderless word may read
  as a label not an action on first contact. Low priority.

## Fixed as follow-ups

- F1 → PR: route the alert hold through the undo queue.
- F2 → PR: stop rendering code badges (ids kept for anchors).

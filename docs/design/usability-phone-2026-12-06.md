# Phone usability pass — 6 Dec 2026

Production build (`next start`), Playwright/Chromium with touch emulation (`isMobile`, `hasTouch`) at
360×740 and 390×844, plus 1440×900 for reference. Every route was measured for horizontal scroll,
interactive targets under 44 px, text under 12 px (SVG text scaled to its on-screen size) and page
height in screens. Then the six reviewer tasks were tapped end to end. Screenshots are in
`usability-phone-2026-12-06/`, and the full measurements are in `usability-phone-2026-12-06/raw-log.txt`.

## Hard bar

| Check | 360 | 390 | 1440 |
|---|---|---|---|
| Horizontal scroll (all routes) | 0 px | 0 px | 0 px |
| Targets under 44 px | 1 ("…" note actions, 30×44) | 1 (same) | n/a (mouse) |
| Text under 12 px | **14 runs at 4.0 px** (cash chart) | **14 at 4.4 px** | 14 at 11 px |
| Sticky Approve in thumb reach | yes, 44 px, bottom 7% | yes, bottom 6% | n/a (in sidebar) |
| Undo toast clear of the action bar | yes, 19 px gap | yes, 19 px gap | yes |
| Case page within two screens | **deal 5.1, others 1.9–3.6** | **deal 4.3, others 1.6–3.1** | 1.0–2.8 |
| Client Call CTA in thumb reach | yes, 48 px | yes, 48 px | — |

## Tasks (360 and 390)

| Task | Taps | Dead ends / read twice | Result |
|---|---|---|---|
| Clear the queue (/desk → each case → act) | 4 per case (Open, Approve, Menu, Queue) + a 5 s wait | Leaving within the undo window drops the decision with no warning. The queue never changes, and after saving it still says "7 cases need you". There is no next-case link. | **Fail** (F1) |
| Open a case, read it, approve | 2 | The STOP alert (£4,324 held) starts on screen 2.7 at 360, below the ask and the verdict. | Pass, slow scan (F3) |
| Undo from the toast | 1 | Undo is 69×44 and clears the bar | Pass |
| Edit the draft reply, then approve | 6 + 4.1 screens of scrolling at 360 (3.3 at 390) | The sticky **Edit** does not open the draft. It queues an "edit" decision and focus drops to `<body>`. The textarea then sits partly under the sticky bar and the toast. | **Fail** (F2) |
| Hold a payment | 1 + 1.8 screens of scrolling | The alert's "Keep payment held" and the bar's "Hold payment" are two different holds. No reason is asked. "Hold payment" also shows on cases with no payment. | Pass, confusing (F5) |
| Client view from a chat link (/client/larkhall) | 0 to read, 3 to reply | The reply form covers 40% of the screen and doesn't repeat the question, so the client scrolls back up to re-read it. | Pass (F6) |

## Findings, worst first

1. **F1 — Decisions are lost when you leave the case inside the undo window.** (Critical)
   Approve, then Menu → Queue within 5 s: `/api/decisions` records nothing and nothing warns you.
   The queue reads only engine status, so the "clear the queue" task never ends. *Poka-yoke; goal gradient.*
   ![toast](usability-phone-2026-12-06/360-toast.png)
2. **F2 — The sticky "Edit" doesn't edit.** (High)
   It records an "edit" decision for 5 s. The real draft is 4 screens down, behind a "Draft reply"
   button, and when the textarea gets focus it lands under the fixed bar. *Feedforward; signifiers.*
   ![edit tap](usability-phone-2026-12-06/360-edit-tap.png) ![draft](usability-phone-2026-12-06/360-draft-edit.png)
3. **F3 — The case page is not scannable in two screens.** (High)
   The deal case runs 5.1 screens at 360. The header (meta, "…", tabs) fills half the first screen,
   and the STOP alert that holds money comes third, after the ask and the verdict. *Tesler's law
   (the page should absorb the length); spatial model.*
   ![case first viewport](usability-phone-2026-12-06/360-case-first.png)
4. **F4 — The cash chart text renders at 4 px on phones.** (High, hard-bar break)
   The 880-wide SVG viewBox is scaled down to about 300 px, so the axis, month and "Low" labels are
   unreadable. It is still 11 px at 1440. *Signifiers (the labels carry the answer).*
   ![chart](usability-phone-2026-12-06/360-chart.png)
5. **F5 — There are two hold actions with no reason.** (Medium)
   "Keep payment held" (alert) and "Hold payment" (case) look the same. Neither asks why, and the
   case one shows on VAT, receipts and channel checks. *Feedforward.*
   ![hold](usability-phone-2026-12-06/360-hold.png)
6. **F6 — The client reply doesn't show what it answers.** (Medium)
   The reply sheet takes 40% of the 360 screen and hides "One question for you", so the client
   reads it twice. *Recognition over recall.*
   ![client reply](usability-phone-2026-12-06/360-client-reply.png)
7. **F7 — The "…" note-actions button is 30×44.** (Low) It is under 44 px wide on both phones. *Signifiers.*
8. **F8 — Queued state is only in the toast.** (Low) All three sign-off buttons dim for 5 s and
   none says what is pending. *Feedforward.*

## What passes

The touch bar holds on /desk and /client at both widths. There is no horizontal scroll anywhere.
Every desk and client target is at least 44 px. The undo toast stacks 19 px above the action bar,
and the client Call CTA (48 px) sits in the thumb zone. Reference at 1440:
`1440-desk.png`, `1440-case-larkhall-deal-check.png`.

## Fix plan

One PR each, worst first: F1 (flush queued decisions on leave; the queue shows this session's
decisions), F2 (Edit opens the draft in a bottom sheet), F3 (STOP alert first; compact phone
header). F4–F8 stay open after those three.

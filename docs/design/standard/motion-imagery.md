# Motion, interaction and imagery

Labels: **[standard]** WCAG/spec; **[source]** cited fact (report 6 unless named); **[opinion]** practitioner
default or ours, not a law.

## Motion rules

1. **Every animation has one named purpose:** feedback, spatial continuity, state change, explanation, or a
   deliberate moment of delight. No purpose: change state instantly. [source: Vercel guidelines, report 2]
2. **CSS first.** Animate `transform` and `opacity`; never `transition: all` (the checker warns). Blur and
   big shadows cost paint; profile before `will-change`. [source: Vercel, web.dev]
3. **Motion follows input, never takes it over:** no scroll-jacking, no forced scroll speed, no wheel capture.
   Make motion cancellable and interruptible. [source]
4. **Reduced motion is a designed state,** not deletion: remove travel, parallax, autoplay and loops; keep
   short opacity feedback where it carries meaning; nothing stays hidden. [standard: WCAG 2.3.3 AAA via
   technique C39; 2.2.2 A needs pause/stop/hide for anything moving over 5 s; 2.3.1 A no more than 3 flashes
   per second]
5. **Hover only where hover exists:** gate hover motion with `@media (hover: hover) and (pointer: fine)`;
   no core action discoverable only on hover. [source]
6. **Don't animate controls people hit hundreds of times a day** (a list row, a nav item) beyond a colour
   change. [source: Emil Kowalski]
7. **Content is visible without JavaScript.** A reveal that starts at `opacity: 0` must not depend on JS to
   finish. [source]

## Motion tokens [opinion: practitioner defaults, report 2 and 6]

| Interaction | Duration | Easing |
|---|---|---|
| Button press | 100-160 ms, `scale(0.97)` on `:active` | `cubic-bezier(0.23, 1, 0.32, 1)` (crisp ease-out) |
| Hover / colour change | 120-180 ms | `ease` |
| Tooltip, small popover | 125-200 ms (delay before the first, none between siblings) | ease-out |
| Menu, dropdown | 150-250 ms, origin at the trigger | ease-out |
| Modal, drawer | 200-500 ms (long end only for big travel) | ease-out in, faster out |
| Element already on screen moving or morphing | 200-300 ms | ease-in-out |
| Route cross-fade (View Transitions) | 120-180 ms | ease |
| Stagger in a meaningful group | 30-80 ms between items | - |
| Constant motion (progress, marquee) | - | linear |
| A data explanation (a chart morphing) | up to ~1 s, single stage | ease-in-out |

Never scale from 0; start at 0.9-0.97 with opacity [source]. Most UI motion stays under 300 ms [opinion].

### Exact values the checker holds you to [source: playbook section 6, Kowalski STANDARDS, M3 tokens]

- **Durations:** press 100-160 ms with `scale(0.95-0.98)`, tooltip 125-200 ms, dropdown 150-250 ms, modal
  or drawer 200-500 ms, routine feedback under 200 ms. Over 500 ms only for peripheral motion (a toast
  settling: Sonner uses 400 ms). Use 4 durations at most (e.g. 120 / 160 / 240 / 400 ms) and 3 easings.
- **Named easings** (Material 3): `--ease-standard: cubic-bezier(0.2, 0, 0, 1)` for state changes and
  movement on screen, `--ease-enter: cubic-bezier(0.05, 0.7, 0.1, 1)` (emphasized decelerate) for things
  arriving. The crisp `cubic-bezier(0.23, 1, 0.32, 1)` above is an acceptable third. `linear` is for
  constant motion only (spinners, progress, marquees), never for a UI transition.
- **Opacity and colour never bounce;** only position and size may overshoot (M3 Expressive springs).
- **No motion on high-frequency actions:** keyboard-driven lists, typing, a row hit hundreds of times a day.
  Removing motion from core interactions made them feel faster [source: Rauno Freiberg].
- **Hover motion** sits inside `@media (hover: hover) and (pointer: fine)`.
- **Skeletons only for waits over 1 s,** shaped like the real content; under 1 s show nothing [source:
  Fluent 2]. Optimistic items look pending until confirmed; a failure says why and keeps the input
  [source: React `useOptimistic`].
- **Frame budget:** a frame is 16.7 ms and the browser needs some of it; keep animation work per frame
  around 10 ms [source: web.dev rendering performance].
- **React with Motion:** wrap the app in `<MotionConfig reducedMotion="user">` and keep a CSS
  `prefers-reduced-motion` block for shimmer, parallax and video (MotionConfig only covers transform and
  layout). Anything moving on its own for over 5 s can be paused [standard: WCAG 2.2.2].

`slop-check`'s `motion-tokens` check reads the CSS and warns on the first three and the hover rule.

```css
:root {
  --ease-standard: cubic-bezier(0.2, 0, 0, 1);   /* M3 standard */
  --ease-enter: cubic-bezier(0.05, 0.7, 0.1, 1);  /* M3 emphasized decelerate */
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --dur-press: 140ms; --dur-hover: 160ms; --dur-menu: 200ms; --dur-modal: 280ms;
}
.btn { transition: transform var(--dur-press) var(--ease-out), background-color var(--dur-hover) ease; }
.btn:active { transform: scale(0.97); }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }
}
```

The blanket reduced-motion reset is a safety net; still design the reduced state of each signature moment.

## Libraries: the smallest tool that does the job [source: report 6]

| Tool | Use when | Avoid / cost |
|---|---|---|
| CSS transitions, WAAPI, View Transitions, scroll-driven animations | States, hover, press, reveals, route cross-fades | Feature-detect `document.startViewTransition` and `animation-timeline`; keep a static state |
| Motion (motion.dev) | React UI with gestures, layout animation, springs, coordinated states | Overkill for one fade. `reducedMotion="user"` only stops transform/layout; use `useReducedMotion` for autoplay too |
| GSAP (+ScrollTrigger) | Real timelines, SVG/text choreography, pinned scrollytelling | Clean up (`useGSAP()` / `gsap.context()`). Free for commercial use since April 2025 under its own standard licence, which is not MIT |
| Lenis | A deliberate smooth-scroll feel synced to WebGL | Not a polish badge. Needs RAF wiring, anchor config; respects reduced motion by default |
| Rive | A state-machine character or interactive vector that reacts to app state | Runtime and asset cost; pause offscreen |
| Three.js / WebGL | Real spatial interaction (a viewer, a globe, a map) | Render on demand; always a static fallback (Stripe's globe had one if it missed 60 fps) |

A carefully rendered still often beats a live scene: Linear's homepage used Blender renders of its real UI
rather than the Three.js study [source: nelson.co].

## Imagery: pick the medium that proves the claim [source: report 6, NN/g]

| Medium | Choose when | Treatment |
|---|---|---|
| Product UI | Software: the visitor needs to see what it does | The real interface with real-shaped data, one feature isolated, text legible. Live HTML beats a blurry PNG. |
| Real photography | People, places, physical products | Real team, real place, specific scenes. Generic stock people are often ignored (NN/g eye-tracking). |
| Illustration | An abstract workflow needs explaining | One visual language, one line weight, controlled colour (Headspace, Mailchimp 2019, Notion 2020 in the library). |
| Data as image | The product makes data (the sample page's tide curve) | The output itself, drawn well. |
| 3D / motion design | Shape, depth or spatial interaction is the story | Static alternative; check text contrast over it. |

For a hackathon demo the hero is almost always **the product's real output**, not a mood picture.

Image delivery [source: web.dev]: `<picture>` for art direction, `srcset` + `sizes`, AVIF/WebP, intrinsic
`width`/`height` so nothing shifts, never lazy-load the LCP image, `fetchpriority="high"` on it. Alt text says
what the image shows when it carries content; decorative images get `alt=""`.

Starter crops [opinion]: 16:10 product frame, 4:5 portrait, 3:2 object/process; a separate mobile crop when
the subject moves.

## Performance budget [source: web.dev Core Web Vitals]

LCP <= 2.5 s, INP <= 200 ms, CLS <= 0.1 at the 75th percentile, mobile and desktop separately. Lab tools
cannot measure INP (no real input). A heavy hero (video, WebGL, big scroll library) is a design decision with
a budget. Nuvemshop's 2026 case: removing first-section transitions and lazy-loading above the fold took LCP
health from 57% to 96% (observational, several changes combined). For a full check use the taste skill's
`perf.mjs` or Lighthouse CI.

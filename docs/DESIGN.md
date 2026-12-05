# Design notes

House art direction for the review screen. The visual language is owner-approved; accessibility fixes keep the look and change only what fails a standard.

## Concept: the ledger at night

Fiona signs off money at the end of a day. The screen is an approvals desk: a near-black ground ruled like ledger paper, slate cards with hairline edges, status pills in four signal colours (mint ok, amber pending, coral missing, blue info), and one amber action that says "approve". Type is IBM Plex throughout: Sans for reading, Mono for figures and references, and **IBM Plex Sans Condensed** for headings.

Why Plex Sans Condensed: it shares Plex Sans's skeleton, so a heading and the figure under it read as one family; its narrow, squared shapes look like a printed ledger header rather than a startup landing page; and it fits long questions ("Can Maya take Steamline's 1,400 kg/month order?") on two lines at 320px. It replaces Arimo, a metric clone of Arial. Space Grotesk and Geist were rejected as the faces most generated sites already use; Instrument Sans was too soft for a money screen.

## Tokens

All tokens live in `web/app/globals.css` under `@theme` / `@theme static`.

| Group | Token | Value | Use |
| --- | --- | --- | --- |
| Type | `--text-display` | 28px / 1.1 / -0.02em / 600, Plex Sans Condensed | Page question, verdict (`.display-title`) |
| Type | `--text-title` | 20px / 1.25 / -0.01em / 600, Plex Sans Condensed | Card headings (`.card-title`) |
| Type | `--text-body-lg` | 16px / 1.5, Plex Sans | Lead lines, inputs on phones |
| Type | `--text-body` | 14px / 1.5, Plex Sans | Rows, buttons, prose |
| Type | `--text-caption` | 12px / 1.4 / +0.01em | Pills, meta, labels (the floor: nothing under 12px) |
| Type | `--text-mono` | 12px / 1.4, Plex Mono, tabular | Figures (`.num`), references |
| Space | `--spacing` | 4px grid | Only 0 4 8 12 16 24 32 40 48 64 96 px: `p-1`, `p-2`, `p-3`, `p-4`, `p-6` ...; cards pad 16px |
| Elevation | `--color-edge-1/2/3` | white at 8% / 14% / 22% | Resting card / control, popover / hover, raised |
| Elevation | `--shadow-*`, `--drop-shadow-*` | cleared | Shadow utilities render nothing |
| Radius | `--radius-button` / `--radius-card` / `--radius-pill` | 12px / 14px / 999px | Flat buttons, cards, status pills |
| Motion | `--dur-quick` / `--dur-enter` | 150ms / 400ms | Hover, colour, press / entrances and travel (also Tailwind's default `transition`) |
| Motion | `--ease` | `cubic-bezier(.2,.7,.2,1)` | The one easing |
| Motion | `--duration-ambient` | 48s | Ground drift (loop) |
| Focus | `--focus-ring-color/width/offset` | amber `#f2b705`, 2px, 2px | Every `:focus-visible` (9.99:1 on cards) |
| Colour | ground / card / ink | `#0c0f12` / `#12161b` / `#f2f5f7` | Unchanged house palette |

**Ambient ground.** A fixed, click-through layer of film grain and a 48px grid in `--color-edge-1`, drifting one cell per 48s and fading down the page at 0.35 opacity. It stops under `prefers-reduced-motion`.

**Primary glow.** `.btn-light.primary-action` puts a breathing amber halo behind the button; the button stays flat. Use it on **one** button per screen (Approve on the review screen).

## Do and don't

| Do | Don't |
| --- | --- |
| Raise a surface with a brighter edge (`edge-1` to `edge-2`) | Add `box-shadow`, `drop-shadow` or blur for depth |
| Keep buttons flat: solid amber primary, hairline ghost | Gradients, inner shadows or glow on any button except the one `primary-action` |
| Use the type tokens and the 4px grid | Invent sizes like 10.5px or paddings like 18px |
| Put figures in `.num` (Plex Mono, tabular) | Set money in the display face |
| Reserve strong red for the payment hold | Use red for ordinary negatives (use soft coral) |
| Drive motion from the duration and easing tokens | Loop motion on content; only the ground and the primary halo loop |

## Allowed design-gate exceptions (`--allow`)

| Tell | What it is here | Reason |
| --- | --- | --- |
| `warm-editorial` cluster | Mono labels and reference codes (IBM Plex Mono), warm accent (amber primary action, terracotta/red alert), tracked uppercase eyebrows | House art direction, owner-approved. |
| `dark-ground` | Near-black ground (`--color-ground: #0c0f12`) with slate cards and hairline borders | House art direction, owner-approved. |

## Colour rules

- Strong red is reserved for the Bluebell payment hold (A0). Fills behind white text use `--color-alert-strong` (`#c23123`, 5.59:1 with white). `--color-alert` (`#e5483a`) stays for red text on the dark ground (4.87:1).
- Elsewhere, negative cash uses the soft coral inside `.on-dark`.

## Copy and controls

- State figures directly ("30-day terms: lowest balance becomes £10,335.33 on 2027-02-09"); avoid "X instead of Y" / "without the" contrast framing.
- Buttons use sentence case.
- Every input has an accessible name; a placeholder is never the only label.

## Type scale

Pixel sizes in use: 10, 11, 12, 13, 14, 15, 16, 20, 22, 24, 28. Half-pixel steps (10.5, 11.5, 13.5) were folded into their neighbours.

New work uses the five type tokens above; existing `text-[Npx]` classes move onto them as their owners touch the files.

## Slop check (5 Dec 2026)

| Check | Result | Evidence and fix |
| --- | --- | --- |
| Default fonts | PASS (was FAIL) | Display face was Arimo (Arial clone). Fixed: IBM Plex Sans Condensed via `next/font`; body Plex Sans, figures Plex Mono. |
| Tailwind default palette | PASS | No `gray-`/`slate-`/`blue-500`-style classes in `components/` or `app/`; every colour is a house token or hex. |
| Purple gradients | PASS | No purple or violet anywhere; the only gradient is a text-fade mask in `MobileMore`. |
| Emoji icons | PASS | Icons are SVG. `✓` and `✕` in the agent run are text dingbats, not emoji. The emoji in Maya's WhatsApp message is her content. |
| Glass | PASS (note) | The phone action bar in `ReviewScreen` has `backdrop-blur`, but `.on-dark` paints it solid, so nothing shows through. Fix for its owner: drop the class. |
| Hero + 3 cards | PASS | The page opens on Fiona's question and a dense working grid, not a marketing hero over three feature cards. |
| AI copy | PASS | No "seamless", "unlock", "effortless", "elevate" or similar; copy states figures. |
| Contrast AA | FAIL (one item) | See table below. `ScenarioGrid` label `#777` is 4.06:1 at 10px. Fix for its owner: use `text-muted` (6.56:1). |
| Reflow at 320px | PASS | Playwright at 320px: `scrollWidth` 320 = `clientWidth` 320; headings wrap, actions stack. |
| Reduced motion | PASS | Global rule shortens all transitions and animations; the ground drift and primary halo are set to `none` (checked in Playwright with `reducedMotion: "reduce"`). |

Remaining hairline-rule gaps for component owners: `CommandPalette` and the A0 alert still use arbitrary `shadow-[...]` values (the alert glow is the deliberate red-alert exception).

## Contrast on cards

WCAG 2.x ratios, computed with alpha colours composited over the card (`#12161b`) and the darkest workspace (`#060708`). AA needs 4.5:1 for text, 3:1 for focus rings.

| Text | On card | On workspace |
| --- | --- | --- |
| Ink `#f2f5f7` | 16.59 | 18.41 |
| Ghost button ink (86%) | 12.44 | 13.54 |
| Default pill ink (64%) | 7.32 | 7.59 |
| Muted ink (60%) | 6.56 | 6.79 |
| Muted ink under the ambient ground (+3% white) | 6.35 | |
| Mint `#4fd1a5` | 9.51 | 10.56 |
| Amber `#f2b705` | 9.99 | 11.09 |
| Coral `#ff8e80` (`.on-dark` alert) | 8.16 | 9.06 |
| Alert red `#e5483a` | 4.60 | 5.11 |
| Grid row head `#aaa` / header `#888` | 7.82 / 5.12 | 8.68 / 5.69 |
| Grid label `#777` | **4.06 (fails)** | 4.50 |
| Pill ok / pending / missing / info, on its 11% tint | 7.74 / 8.13 / 5.66 / 6.24 | |
| White on held pill `#c23123` | 5.59 | |
| `#241900` on amber primary | 9.51 | |
| Focus ring amber vs card | 9.99 | |

# Design notes

House art direction for the review screen. The visual language is owner-approved; accessibility fixes keep the look and change only what fails a standard.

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

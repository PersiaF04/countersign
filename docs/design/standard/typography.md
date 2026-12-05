# Typography

Labels used here: **[standard]** a WCAG or spec requirement; **[source]** a cited fact from the research
(`sources.md`); **[opinion]** a design recommendation, the research's or ours. Font choices are always
[opinion]: no source proves a font is "underused" or better (report 5 says so explicitly).

## Rules

1. **Choose by role, not fashion.** Decide display, text and data/code roles, then pick a family for each.
   One family can take two roles. Two families is the norm, three the maximum. [opinion, report 2 and 5]
2. **Inter is not banned.** Linear uses Inter Display for headings and Inter for text, on purpose [source:
   linear.app/now]. What reads as default is one overused sans carrying every role with no display treatment.
   If you use Inter, Geist, Roboto, Poppins and the like, say why in `DESIGN.md` and pass
   `--allow one-overused-font="reason"` to the checker.
3. **A less common font used generically is still generic.** Distinction comes from the role, the scale jump,
   weight contrast and layout as much as from the family. [source: report 2]
4. **Check the letterforms at the size you use them:** `0/O`, `I/l/1`, `rn/m` must stay distinct in UI text.
   [source: Google Fonts accessibility knowledge]
5. **Serif display + small mono labels is the new "tasteful AI" default** (with a cream ground and a
   terracotta accent it is Anthropic's own look). A serif is fine; the bundle fails `cluster-warm-editorial`.
6. **Space Grotesk, Clash Display and Satoshi are becoming the new defaults** in AI output; Anthropic's own
   cookbook notes that Space Grotesk can turn into a repeated choice. Use them with the same scrutiny as
   Inter. [source: report 4]

## Typefaces with licences

Open-licensed families can be self-hosted and bundled (OFL: you may bundle and ship them, not sell the font by
itself; include the licence text when you distribute the files) [source: OFL-FAQ]. Serve WOFF2 (about 30%
smaller than WOFF) [source: web.dev]. Check the licence file in the package you actually download.

| Family | Roles | Licence | Notes |
|---|---|---|---|
| IBM Plex Sans / Serif / Mono / Sans Condensed | text, data, code | OFL [source] | Technical but not fashion-led; the whole family pairs with itself. |
| Instrument Sans | UI, headings | OFL [source] | Variable sans with stylistic options. |
| Instrument Serif | display only | OFL [source] | Condensed display face meant for large sizes; not for UI labels. |
| Newsreader | display, long reading | OFL [source] | Variable serif by Production Type, designed for continuous on-screen reading; has optical sizes. |
| Fraunces | display | OFL [source] | Soft "wonky" old-style serif with optical sizes; editorial and warm. |
| Source Sans 3 | text, UI | OFL [source] | Designed for UI environments. |
| Figtree | headings, UI | OFL [source] | Friendly geometric sans. |
| Sora | display | OFL [source] | Characterful wide sans for a launch headline. |
| Geist Sans / Mono | UI, code | OFL [source] | Vercel's family; restrained developer voice (and therefore common on dev-tool sites). |
| Bricolage Grotesque | display | OFL [source] | Named by Anthropic as distinctive; expressive at large sizes. |
| JetBrains Mono, Fira Code | code | OFL [source] | Code roles only. |
| Crimson Pro, Playfair Display | editorial display | OFL [source] | Named in Anthropic's cookbook for editorial work; Playfair is very common, use with care. |
| Söhne | display, text | Commercial (Klim) [source] | Pentagram used it for Isomorphic Labs. Paid licence. |
| Clash Display, Satoshi, Cabinet Grotesk | display | Fontshare free licence (ITF); check terms [opinion] | Named in Anthropic's cookbook; increasingly common in AI output. |
| Hanken Grotesk, Schibsted Grotesk, Familjen Grotesk, Archivo, Epilogue | text, UI | OFL (Google Fonts) [opinion: editor's picks, not in the research] | Solid alternatives to the usual sans. |
| Literata, Spectral, Young Serif, Gloock | reading, display | OFL (Google Fonts) [opinion: editor's picks] | Serifs with character. |
| Martian Mono, Commit Mono | data, code | OFL [opinion: editor's picks] | Monos with a voice. |
| Big Shoulders Display, Syne, Schibsted Grotesk | display (condensed / wide / grotesk) | OFL (Google Fonts) [opinion: used in the tide directions] | Strong voices that are not the usual picks. |
| Atkinson Hyperlegible | text | OFL on Google Fonts [opinion] | Designed for low-vision legibility; a good choice when legibility is the brand. |

## Pairings by site type [opinion]

From report 5 unless marked. Treat as first drafts and test with the real strings.

| Site type | Pairing | How to use it |
|---|---|---|
| Dev tool | Instrument Sans + IBM Plex Mono | Sans for UI and headings; mono only for code, IDs and tabular data. |
| Dev tool (alt, ours) | IBM Plex Sans + IBM Plex Mono, Newsreader for one editorial headline | A technical voice that is not the Geist/Inter look. |
| Consumer app | Figtree + Source Sans 3 | Figtree for brand headings, Source Sans 3 for text and controls. |
| Portfolio | Newsreader + Instrument Sans | Newsreader for case-study titles and reading; sans for navigation and metadata. |
| Editorial | Fraunces or Newsreader + Source Sans 3 (ours) | Serif for headlines and body; sans for UI chrome. |
| Hackathon demo | Sora + IBM Plex Mono | Sora for a large headline; mono for code, metrics and status. Keep body in the headline sans unless the page has a lot of reading. |
| Hackathon demo (alt, ours) | One family worked hard: Instrument Sans (width + weight axes), Familjen Grotesk, or Anybody (variable width and weight, type as data) | The v3 tide directions: the lock screen, two beaches, the water line. (The v2 picks Big Shoulders, Syne and Schibsted were fine fonts in generic directions: the font was never the problem.) |
| SaaS (ours) | Bricolage Grotesque or Instrument Serif display + Hanken Grotesk text | A display face with character over a quiet text sans. |

## Scale [standard where marked]

- **Pick a ratio and name the steps.** 1.2 (Minor Third) for dense product UI, 1.25 (Major Third) for
  marketing [source: report 2, Utopia]. At 16px and 1.2: 13.33, 16, 19.2, 23.04, 27.65, 33.18, 39.81, 47.78.
  At 1.25: 12.8, 16, 20, 25, 31.25, 39.06, 48.83, 61.04. Assign sizes to roles, never invent one per component.
- **Body:** 16-18px, line-height 1.45-1.6, measure 55-75 characters (about 66 ideal) [source: web.dev,
  Butterick, USWDS]. Headings 1.05-1.2. Use `max-inline-size: 66ch` for reading text.
- **Display jump:** an h1 at least 2.5-4x the body size gives the first screen a clear focal point
  [opinion; Anthropic's cookbook suggests extreme size and weight jumps for expressive work].
- **Fluid type:** `clamp(rem-min, rem + vw, rem-max)`, never `vw` alone, which blocks user zoom [standard
  support: WCAG 1.4.4 resize to 200%; source: web.dev]. MDN notes that the clamp bounds decide whether text
  can still reach 200% when the user zooms; test it at 200% rather than trusting the formula [source: MDN
  clamp(), via report 2].
- **Mobile inputs at 16px or more** (avoids iOS zoom on focus); never disable zoom [source: Vercel guidelines].
- **Tabular numerals** (`font-variant-numeric: tabular-nums`) for tables, prices and changing figures [source:
  Vercel guidelines].
- **Text-spacing override must not clip:** line-height 1.5x, paragraph spacing 2x, letter spacing 0.12em, word
  spacing 0.16em [standard: WCAG 1.4.12].

Starter fluid scale, 360px to 1440px [source: report 5]:

```css
:root {
  --type-body: clamp(1rem, calc(0.9583rem + 0.1852vw), 1.125rem);
  --type-h3: clamp(1.375rem, calc(1.25rem + 0.5556vw), 1.75rem);
  --type-h2: clamp(1.75rem, calc(1.5rem + 1.1111vw), 2.5rem);
  --type-h1: clamp(2.25rem, calc(1.6667rem + 2.5926vw), 4rem);
}
```

## Loading

Self-host WOFF2 with `font-display: swap`, preload only the face used above the fold, subset when you can.
Each extra family and weight costs bytes on the LCP path [source: web.dev font best practices]. Google Fonts
is fine for a hackathon; self-host for a product.

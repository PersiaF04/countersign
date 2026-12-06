# Copy that does not sound generated

The taste skill already has the deepest copy layer (`design-taste-frontend/references/copy.md`,
`copy-voice.md`, `copy-tells.md`, `copy-moves.md`, `copy-registers.md`) and the linter `copy-lint.mjs`, which
`slop-check` runs for you. Read those for a marketing site. This page is the short version plus what the
research adds.

## What the research says [source: report 5]

- AI-text detectors are unreliable (they flag lightly polished human writing; prompting evades them). So lint
  for **vague claims, missing facts and stock phrasing**, not for "sounds human".
- A banned-word list is a prompt for editing, not proof of quality: bland copy can avoid every banned word.
  Every flagged phrase needs a rewrite with a real fact, not a synonym.
- GOV.UK interface writing: important words first, drop needless words, one `h1` that says what the page
  does, short direct labels, concise errors, no jokes in errors.

## The voice card (put it in DESIGN.md before writing copy)

1. **Audience and job:** who reads this, in which moment, to decide what.
2. **Voice in three words** plus what it is not: "plain, local, candid; not hype, not cute".
3. **Facts you may use:** the real numbers, names, inputs and outputs. Nothing else gets claimed. Never invent
   customers, testimonials, logos, metrics or "trusted by" lines. A hackathon page can say "built in 24
   hours" and show the demo; it cannot say "loved by thousands".
4. **Two approved sample lines** in the voice.
5. **The voice chart** (Podmajersky, *Strategic Writing for UX*, 2025): one line each for concepts (the
   ideas we lead with), vocabulary (our nouns, and the glossary: one noun per thing on every screen),
   verbosity, grammar, punctuation and capitalisation (sentence case everywhere [source: Material 3]). The
   voice stays fixed; the tone moves with the moment (calm in errors, brief in success) [source: Mailchimp].
6. **Reading level:** grade 7 [source: Shopify content guidelines]. People read 20-28% of a page, so the
   heading, the button and the hint beside it carry the meaning [source: NN/g].

## Countersign glossary

- **Countersign and send to {first name}** is the sign-off button when the firm has a channel set and a checked draft
  will go out, else
  **Countersign and save** (the phone bar drops "to {name}"). Never "Approve and save": the button names
  where the approval goes.

## Interface states [source: playbook section 6 "Microcopy"]

- **Errors** say what happened, how to fix it and what happened to the user's work: "Choose a CSV under
  5 MB. Your other answers are saved." not "Upload failed" or "Something went wrong". No apology for
  validation, no jokes ("Oops"), entered values kept, the message next to the field [source: GOV.UK error
  message]. Validate on blur, then live once an error shows [source: Baymard].
- **Four states, four messages:** loading ("Loading your bookings"), first use (what goes here and the one
  action, or a sample marked as a sample), no match ("No events match 'jazz'. Clear the filter"), failed
  (the error formula). Never "No results" while loading, never "No data" [source: Shopify empty states].
  Each empty state has one primary action and at most one secondary.
- **Confirm only the irreversible**, naming the item and the consequence: "Delete 'Design meetup'? This
  can't be undone." with "Cancel" / "Delete event". Never "Are you sure?" with "OK". Everything else gets
  undo instead of a dialog [source: Apple alerts].
- **Success** names the result and where it went ("Invitation sent to 24 guests"), not "Operation
  successful" or "Woohoo!".
- **Numbers, dates, plurals** through `Intl`, never string assembly: `Intl.DateTimeFormat('en-GB',
  { day: 'numeric', month: 'long', year: 'numeric', timeZone })` gives "6 May 2026"; deadlines carry a time
  zone; `Intl.PluralRules` / `Intl.NumberFormat` for "1 file" / "3 files" and "1,204"; exact counts where
  someone decides [source: GOV.UK style, MDN].
- **No invented ETAs or percentages** ("ready in 10 seconds"); see `ai-product.md`.

`slop-check`'s `state-copy` and `button-case` checks flag the stock lines and Title Case buttons.

## Rewrite moves

| Generic | Specific | Move |
|---|---|---|
| "Supercharge your workflow with AI." | "Paste a server log to find the first failing request." | Name the real input and output. |
| "Get started" | "Open the live demo", "Create a project" | Button = verb + object, matches the next screen. |
| "Seamless integration" | "Two lines in your `next.config.js`." | Replace the adjective with the step count. |
| "Powerful analytics" | "Every query under 200 ms on 10 million rows." | Replace the adjective with the figure (only if true). |
| "Why choose us?" + three cards | One heading that states the claim, and the proof under it | Headings carry nouns and claims, not questions. |
| "You have entered the wrong password." | "Wrong password." | Important words first (GOV.UK's own example). |
| Long feature list | One honest limit ("What it will not tell you") | Candour reads as human and builds trust [opinion]. |

## Banned or flagged phrases

`copy-lint` FAILs on its ban list (delve, tapestry, elevate, unlock, unleash, empower, supercharge, seamless,
effortless, cutting-edge, revolutionary, transformative, next-level, world-class, best-in-class, game-changer,
state-of-the-art, leverage, robust, powerful, and more) and on stock lines ("In today's fast-paced world",
"Unlock the power of", "Say goodbye to", "Whether you're A or B", "Join thousands of", "Ready to transform
your X?", "Look no further", "at your fingertips", "It's not just X, it's Y"). It WARNs on shapes: "-ing"
riders (", ensuring a smooth start"), question-then-answer reveals, triplets of adjectives, em-dash tics.
A word that is literal for the trade passes (a climbing harness, a seamless knit).

Also flag, from report 1 and 5: "AI-powered" as a headline (say what the AI does), "intelligent", "insights",
"solution", "platform" with no noun after it, a gradient-coloured single word in the headline, and an all-caps
eyebrow over every section.

Without the taste skill installed, `slop-check` falls back to a 21-pattern built-in list.

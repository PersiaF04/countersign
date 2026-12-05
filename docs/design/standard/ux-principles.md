# UX and interaction principles

Nineteen named principles and patterns, with how strong each one is and how to apply it. Use them in the
build step (every state) and the critique (name the principle a weak spot breaks). Principles are research
or long-standing heuristics; patterns are good practice, not laws. A caveat is part of the rule.

## Principles (well established)

| Principle | What it says | Apply it |
|---|---|---|
| Jakob's law | Users spend most of their time on other sites, so they expect yours to work the same way. | Keep conventions (logo home top-left, cart top-right, search where search lives); spend originality on the idea, not on navigation. |
| Tesler's law | Complexity can't be removed, only moved. | Let the system absorb it: sensible defaults, inferred values, one field instead of three. |
| Recognition over recall | Showing options beats making people remember them (Nielsen). | Visible choices, recent items, labelled icons, autocomplete; never "type the exact code from step 2". |
| Signifiers | Something must show what can be done and where (Norman). | Buttons look pressable, links look like links, drag handles look draggable; no core action only on hover. |
| Feedforward | Tell people what an action will do before they do it. | Verb + object labels ("Delete 3 files"), previews, a hover/focus hint of the result. |
| Proximity (Gestalt) | Things near each other read as related. | Tighter spacing inside a group than between groups (the spacing scale in SKILL.md). |
| Common region (Gestalt) | Things inside one boundary read as a group. | Use a card or a tinted region to group, not one card per item by default. |
| Poka-yoke | Design so a mistake can't be made, or is caught at once. | Disable submit until valid, constrain inputs (date pickers, steppers), confirm only destructive and irreversible actions, undo over confirm. |
| Goal gradient | People speed up as they near a goal (Kivetz 2006). | Show progress through multi-step flows ("Step 2 of 3"), start them partly done where honest. |
| Object constancy | Something that changes state or place should stay recognisably the same object. | Animate from where it was (FLIP, View Transitions); don't cut and re-render in a new spot. |
| Spatial model | People build a mental map of where things are. | Panels slide from the side they live on, back goes back the way it came, keep positions stable between views. |

## Valid, with a caveat

| Principle | What it says | Caveat |
|---|---|---|
| Aesthetic-usability effect | Attractive designs are perceived as easier and get forgiven small problems. | Perceived, not actual: polish can hide real usability problems in testing. Test tasks, not impressions. |
| Labor illusion | Showing the work makes a wait feel worthwhile (Buell and Norton). | Only for real work with real states ("Checking 3 sources"). Fake delays or fake steps are manipulation; see `ai-product.md` and the `fake-progress` check. |
| Postel's law | Be liberal in what you accept, strict in what you send. | Good for human input (any phone or date format, trim spaces). Bad for protocols, APIs, money and security: be strict there. |

## Patterns (good practice, not laws)

| Pattern | Use it | Numbers |
|---|---|---|
| Spinner delay | Don't show a spinner for short waits; a flash of spinner feels slower than nothing. | Show it after ~300-500 ms; once shown, keep it at least ~500 ms so it doesn't flicker. Skeletons for layouts over ~1 s. |
| Hover delay | Don't open hover menus and tooltips on a passing mouse. | Open after ~150-300 ms, close after a short grace (~100-300 ms) so diagonal moves into a submenu work. Hover only inside `@media (hover: hover)`. |
| Scroll snap | Carousels, galleries and paged sections land on items, not between them. | `scroll-snap-type: x mandatory` on galleries; `proximity` for long pages. Never trap vertical page scroll. |
| Sticky headers | Keep navigation or table headers in reach on long pages. | Keep them short (≤ 64 px on desktop, less on mobile); consider hide-on-scroll-down, show-on-scroll-up. |
| Fling | Touch scrolling and swipes carry momentum and settle naturally. | Use native scrolling; for custom drags, velocity-based release with spring settle, not a fixed-duration tween. |

## In critique

For each weak spot, name the element, the principle it breaks and the fix, e.g. "the Save button gives no
sign it saved (feedforward/feedback): show 'Saved' in place for 2 s". A principle is never a reason to add
decoration; it is a reason to change behaviour.

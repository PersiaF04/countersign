# Apple's discipline for the web (principles, not a costume)

From research2 report 2. Apple's HIG guides apps; apple.com product pages market products. Borrow the
reasoning, not SF Pro, glass or black-and-white product photography. A page that copies the surface reads as
an Apple clone; a page that copies the discipline reads as considered. For native apps use `apple-design`.

## The principles, translated

| Principle | Idea | Web decision |
|---|---|---|
| **Clarity** | Legible, understandable, function over adornment | Say what the product does on the first screen; labels say what happens |
| **Deference** | The interface serves the content | The product proof dominates; nav, borders and labels are quiet |
| **Depth** | Layers and motion explain relationships | Use overlap or a transition only to keep context (an input becoming an output) |
| **Hierarchy** | Group and order by importance | One dominant next action; supporting links visibly secondary |
| **Harmony** | Shared rhythm and tone | Curvature, stroke, spacing, image treatment and control density agree |
| **Consistency** | Predictable meaning and behaviour | Same action, same label, same behaviour everywhere |

## Five habits worth borrowing

1. **Restraint.** One promise, one real demonstration, one product-derived identity device, a disciplined
   type and spacing system. Keep everything else quiet enough that those are visible. Restraint means
   choosing what deserves attention, not being sparse or solemn by default.
2. **A promise with a tension, answered by proof.** iPhone Air: "Incredibly light and thin. With the
   power of Pro inside." Thin raises an objection (compromise?), and the following sections answer it
   with design, camera and performance proof. Storyboard your page as claim, objection, proof.
3. **Different proof for different claims.** A material claim needs a material view, a camera claim an
   image comparison, a workflow claim the workflow. Never the same screenshot in five coloured cards.
4. **Pacing.** Alternate a spacious statement, a close encounter with evidence, and a denser explanation.
   Keep a claim next to its proof; put bigger gaps between subjects. Whitespace expresses relationships, it
   is not a luxury tax.
5. **Short declaratives that remove vagueness, not information.** Apple's WWDC25 writing session removes
   filler ("simply", "quickly") and leads with why an action matters. "Reimagine your productivity" becomes
   "Turn lecture notes into a revision plan". A short headline still needs a supporting sentence when the
   visitor does not know the product.

## Typography as an optical system

SF's polish comes from size-specific outlines and dynamic tracking, not from the name. You may not
redistribute SF Pro as a web font (Apple's licence); use `system-ui` or a licensed family. Work one good
family hard: few roles, `font-optical-sizing: auto` where supported, tighter tracking only where the font
tolerates it at display sizes (around -0.02 to -0.035em), body around 1.0625rem / 1.55, measure about 60ch,
tabular numerals only for data. Tune the actual headline, paragraph and labels at every width before
shopping for a second face.

## Glass and motion

Liquid Glass is for a functional layer (navigation, controls) floating over content, used sparingly, never
in the content layer (Apple's materials guidance). NN/g's 2025 critique finds it can hurt legibility. On
the web: a solid, legible baseline; translucency only where seeing the content behind is useful. Motion
supports the experience, stays optional and never carries essential information alone.

## Product-first imagery

The proof is the product doing its job: the real screen in a meaningful state, the real output, the real
object. For a hackathon project that is usually the app showing a real result from real data, not a
floating laptop render.

## What not to copy

Black ground + white product shot + SF-like type + giant headline + glass nav = an Apple costume. Linear
is the better model of adaptation: it took Liquid Glass's translucency and depth for its iOS app but
rejected refraction because it hurt reading in dense work (report 2).

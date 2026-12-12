---
name: icon-guidelines
description: The craft rules that well-made icon sets share, and which Icon Legend check catches each one. Use when drawing or reviewing icons and you want to know why a shape looks off, or before a big batch.
---

# Icon craft guidelines

These are the rules that the big public icon systems agree on, written in our own words and scaled to a 24 px canvas. Scale the numbers with the canvas (half them at 12, two thirds at 16). The library's own style and the person's notes always win over this page: if their library uses a 1.5 px stroke or sharp corners, keep that and use the rest.

Nothing here copies an icon from those sets. Read them for principles only (see Sources).

## Canvas and keylines

- **Keep a clear edge.** Most of the drawing sits inside a 20 × 20 live area, with 2 px of padding at 24. Only reach into the padding when a shape needs the extra weight to look the same size. *Check: clear space (Style fit).*
- **Start from a keyline shape.** The main shape should match one of four: a circle 20 across, a square 18 × 18, a wide box 20 × 16 or a tall box 16 × 20. The square is smaller than the circle on purpose, because a square of the same width looks bigger. *Check: keyline (Style fit, and the agent's draft check).*
- **Overshoot round edges.** Where a round edge lines up with a flat one (a circle next to a box, the bowl of a bag), let the round edge go a little past the line, about 0.5 px at 24, or it looks short. *Check: overshoot.*
- **Center by eye, not by box.** A symmetric icon sits in the exact middle. An uneven one (a play triangle, a megaphone, a person pushing a boulder) moves so its visual weight is centred. *Check: balance.*

## Strokes and corners

- **One stroke weight per icon,** the library's. A thinner line only for real dense detail, never as a fix for a busy icon: take parts away instead. *Check: weight (Style fit), fingerprint weight.*
- **Corners from a small set.** At 24, a 2 px outside radius on shapes 8 px and up, 1 px on smaller ones, sharp where three or more lines meet. Inner corners of a stroked box are square. Keep the same radii across the set. *Check: corners (Style fit), fingerprint corners.*
- **Round joins and caps** on outline sets that use them, the same everywhere. *Check: line ends (Style fit).*
- **Angles in steps.** Prefer 45°, then other 15° steps. Diagonals at 45° land on the pixel grid and stay crisp. *Check: fingerprint angles.*

## Spacing and detail

- **Room between parts.** At least one stroke width (2 px at 24 for a 2 px stroke) between separate parts, and the same for holes inside a shape. If a 2 px circle can't fit in a gap, the gap closes at real size. *Check: gap (draft check), fingerprint gap.*
- **Filled icons cut, they don't fill.** Inner detail is a cut-out from a solid shape, at least 1.5 px wide at 24, and touching parts get a gap between them. *Check: blob and no-cut-out checks.*
- **Least detail that reads.** If a blur of the icon shows a dark knot, there's too much in that spot. Match the library's amount of ink and number of parts. *Check: busy (Style fit), fingerprint coverage and detail.*
- **Flat, front-on views.** Straight-on or side views, no perspective or 3D.

## Geometry

- **On the grid.** Points, arc centres and line ends on whole or half pixels at the real size. Off-grid edges blur on screens that aren't high density. *Check: blurry edge (straight edges off the half-pixel grid); the grid op snaps them.*
- **Smooth curves.** Few points, simple arcs, handles lined up through a smooth point. A small kink where a curve joins another reads as a bump. *Check: join.*
- **Reuse, don't redraw.** A shared part (a document, a person, a plus badge) keeps the same size and place across the library.

## Weight and balance across the set

- **Same visual weight as the neighbours.** Put the icon next to a circle and a square from the library: it shouldn't look darker or lighter. *Check: fingerprint score against the library.*
- **The same hand.** An icon has to sit in its set: same weight, corners, detail and size in the canvas as its closest neighbours. *Check: better-than gate, which compares each new version with the previous one and the 3 closest library icons.*

## When rules clash

Clarity first, then balance, then consistency with the library. A rule may bend to make an icon read; say which one and why.

## Sources (principles only)

- Google Material Symbols system icon guidelines. Material Symbols are Apache-2.0.
- Apple Human Interface Guidelines, SF Symbols and Icons. Apple's symbols may not be copied or imitated; only the general advice (consistent weight, optical alignment, simple and recognizable) is used here.
- IBM Carbon Design System, UI icon design. Carbon's icons are Apache-2.0.
- Lucide contributor design principles. Lucide is ISC.

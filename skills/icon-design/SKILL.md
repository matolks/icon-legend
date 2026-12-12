---
name: icon-design
description: Draw new icons, or fix old ones, so they match an Icon Legend library. Use when the user asks you to draw, make, add or redraw icons, or to make a set look consistent.
---

# Draw icons that match the library

You have the Icon Legend MCP server connected. Every icon you draw should look like it came from the same hand as the rest of the library. Look first, draw small and simple, check at real size, then fix.

## 1. Learn the library

1. `list_libraries`, then ask which library if there's more than one. Pass it as `library` from here on.
2. `list_icons` gives the style (sizes, strokes, corners, line ends, outline or filled, clear space, detail), the person's notes on the library, and its reference icons. Follow the notes: they say what the library is for and how it should look.
3. `view_icon` two or three reference icons at the size you'll draw. If there are no references, look at a few finished icons instead. Note how many parts they use, how big they sit in the canvas and how they handle corners and gaps.

## 2. Plan each icon before drawing

- Pick one idea. Use the picture most people already know for it: a house for home, a magnifier for search, a gear for settings, a bell for alerts, a trash can for delete, a lock for privacy, an arrow into a tray for download. Don't combine two ideas into one icon unless the name asks for both.
- If two names in the set would get the same picture, tell the user and suggest a way to tell them apart.
- No repeats. Run `check_names` on the batch first and skip any the library already has (the same or a near name, like trash and delete). `create_icon` refuses a repeat, by name or by a drawing that looks almost the same. Use `make_anyway` only when the user wants a second one.
- A variation on purpose (Bell off, Bell filled) goes in with `variant_of` set to the original. It's grouped under it and not checked against it.
- Decide the main shape first (a circle, a square, a tall or wide box) so it sits on the library's keylines.

## 3. Draw

Use `create_icon` with add ops, at the library's main size. Then:

- **Least detail that reads.** At 16 px use a few big parts. At 24 px and up a little more detail is fine. Leave out anything that only shows when zoomed in.
- **Room between parts.** Keep gaps at least one stroke wide so parts don't merge at real size.
- **Same weight everywhere.** Use the library's stroke, corner radius, line ends and paint. Don't mix filled and outline parts unless the library does.
- **Size by eye.** A circle or triangle needs to be a little bigger than a square to look the same size. Center by eye too: a play triangle sits slightly right of the middle.
- **Clean geometry.** Straight lines, whole arcs, angles in 15° steps (45° most of all). Points on whole or half pixels. Keep lines in one piece unless a break helps it read, like where two lines cross.
- **Stay inside the clear space.** Nothing crosses the library's edge padding.
- **People.** Use the `figure` shape, never freehand paths. Outline libraries get `"style": "stick"`: single strokes at the library width and a round head about a quarter of the height. Filled libraries get `"style": "filled"`, with the far arm and leg cut apart from the body. Pick a named pose (stand, walk, run, push, sit, wave) or give clear joint angles, bends of 30° or more. Draw the figure first, then props beside it.
- **Filled means cut-outs, not blobs.** A filled icon is a solid silhouette with the inner detail cut out of it, never an outline filled in. Where two filled parts touch or overlap (a hand on a boulder, one person in front of another), keep at least 1 px of gap at 24 between them with the `separate` op, so each part reads.
- **Detail with ops, not hand-typed numbers.** For fine detail use the ops the app carries out exactly: `wave` for a wavy edge (lettuce, water, a torn edge), `offset` to grow or shrink a part by a set amount, `knockout` to cut one shape out of another with a gap, `separate` for a gap where parts touch, plus `radius`, `mirror` and `grid`. `label` names a part ("top bun") so later edits can say which part they mean. Work on one part at a time with the others left alone when only one part is off.
- **No new flourishes.** If the library has a signature detail, use it the same way. Don't invent one.

## 4. Check at real size

1. `view_icon` at every size the library uses. Does it read at a glance? Do parts blur together at the smallest size?
2. `check_icon` and fix everything under Style fit (weight, busy, corners, paint, clear space, keyline) with `edit_icon`. If an icon is heavier or busier than the references, take parts away rather than making them thinner.
3. Look at it next to its references. If it looks bigger, darker or busier than its neighbours, fix that even when the numbers pass.

## Refining several icons at once

When asked to clean up a group, `view_icon` all of them and two or three references first, then fix them as a set: the same weight, corner radius, detail and size in the canvas across the group. Edit each with `edit_icon`, check each with `check_icon`, and look at them side by side before handing over.

## 5. Hand over

Tell the user which icons you added or changed and anything you weren't sure of, such as a name that could mean two things. Once they're happy, `export_svgs` gives the files.

## 6. Place icons in code

When you add an icon to the app itself, call `get_usage` with the place (button, nav, list, toolbar, header, empty, inline, input, badge) and use that size. Keep the tap area, label gap and colour rules it gives. Give an icon-only control an accessible name and a tooltip, and mark decorative icons hidden from screen readers.

## Notes

- Never write SVG by hand. `edit_icon` and `create_icon` keep the drawing editable.
- A locked style can't be changed from here. Draw within it.
- Each icon also needs a plain name, which screen readers read out. Keep names short and say what the icon does, like "Download", not what it shows.

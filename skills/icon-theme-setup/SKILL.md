---
name: icon-theme-setup
description: Set up an Icon Legend library to match this project's UI. Use when the user asks to set up icons, an icon theme or icon sizes from their codebase, or to make Icon Legend match their app.
---

# Set up Icon Legend from this codebase

You're working in the user's own app repo with the Icon Legend MCP server connected. The goal is a library theme and icon style that match how this app really looks, so every icon is drawn and previewed for it. Pick the library, read, propose, wait for a yes, then save.

## 0. Pick the library

Each library has its own icons, style and themes, so a theme belongs to one library. Call `list_libraries` first.

- **One library:** say which one you'll set up and go on.
- **Several:** ask which one this app's icons live in, or offer a new one named after the app. Don't guess, even if one has the app's name.
- **A new one:** call `create_library` with the name once they say yes. If another library already has a style they like, pass it as `copy_style_from`.

From here on, pass that library as `library` to every tool. If the user wants a theme that already exists in another library, `copy_theme` copies it across; then adjust the copy with `set_theme` instead of starting over.

## 1. Read the project

Call `theme_template` for the empty theme.json you'll fill. Look, don't guess. Note the file each value came from; it goes in the template's `sources`.

- **Colours:** CSS custom properties (`globals.css`, `app.css`, `:root` and `.dark` blocks), `tailwind.config.*` `theme.extend.colors`, Tailwind v4 `@theme` blocks, design token JSON (Style Dictionary, Tokens Studio), or a theme object in code (MUI, Chakra, styled-components). Find light and dark values for: background, surface (cards), raised (menus, popovers), text, muted text, faint text, accent (the brand or primary colour), text on accent, danger, success, warning.
- **Radius and font:** the card corner radius (`--radius`, `rounded-xl` on cards) and the body font family.
- **Icon sizes:** search for how icons are sized today: `size={...}`, `h-4 w-4` / `size-5` classes, `width="20"`, `--icon-size`, an `Icon` component's size prop. Group what you find into roles: xs (badges), sm (inline with body text, list rows), md (buttons, inputs, toolbars), lg (tab bars, headers), xl (tiles, empty states). Tailwind `h-4` is 16 px, `h-5` 20, `h-6` 24.
- **Where icons go:** note which size each kind of place uses today (buttons, inputs, list rows, toolbars, tab bars, headers, empty states, badges), how big icon-only buttons are (their tap area), the gap between an icon and its label (`gap-2` is 8 px), and how a selected tab shows it (filled icon, accent colour, or neither).
- **Current icon set:** lucide, heroicons, phosphor, Material Symbols, SF Symbols names, or local SVGs. Open a few. Note the viewBox, stroke width, line caps and joins, and whether they're outline or filled.

## 2. Propose

Fill the template: resolve `var(--x)` and `hsl(var(--x))` to the colour itself, and leave `""` or `null` for anything the project doesn't have. Call `get_theme` with the library to see it as it stands. Then show the user one short proposal:

- the theme name, then light and dark colours as a small table with where each came from
- radius, font and the five role sizes, with the files that set them
- the icon style: the drawing sizes for the library (usually the two most used icon sizes, like 16 and 24) and the stroke at each, matched to the current set (lucide is 2 on a 24 grid, so 1.33 at 16), plus its look: line ends and joins, outline or filled, corner radius and clear space at 24 px

- where icons go: any place whose role differs from what `get_usage` shows, plus the tap area, label gap and selected state if the project does them differently

Say which values you inferred and which you couldn't find. Ask before saving. Don't save on your own.

## 3. Save and check

After the user agrees:

1. `set_style` with the library, sizes and strokes, then `set_look` with the ends, joins, paint, corner and padding you proposed. Pass `update_icons: true` to either only if they said to change icons already in the library, and pass on any icons `set_look` says are worth a look. If the library's style is locked, `set_style` and `set_look` refuse: tell them to unlock it in the app's Style panel, and don't work around it.
2. `set_usage` with only the usage values that differ from what `get_usage` showed, if any.
3. `import_theme` with the library and `files: [{ name: "theme.json", text: <the filled template> }]`. Leave out `id` to add a new theme; pass an `id` from `get_theme` to update that one. If it lists problems, fix them all and call it again. It reports what kept the default and any low contrast; fill gaps with `set_theme` if the project really has those values. If you'd rather hand over the project's own files as they are (its CSS, Tailwind config or tokens), `import_theme` reads those too.
4. Pick one or two icons with `list_icons` and call `render_theme` on them. Look at the picture: is the accent button readable, do the small sizes stay crisp, is any colour wrong? Fix with another `set_theme` call if needed.
5. Tell the user what you saved and to which library, and that the app's Preview tab shows the theme once they open that library. If they're working in the app's browser copy, they bring the file in with Import on the Libraries screen.

## Notes

- Colours can be any CSS colour. `render_theme` reads hex, rgb() and hsl(); others show grey in that picture but work in the app.
- Never write the library file by hand. The tools check every value and keep the file valid.
- To draw icons in the new style next, follow the icon-design skill (the `draw_icons` prompt).
- Nothing here needs an API key. The model doing the work is you.

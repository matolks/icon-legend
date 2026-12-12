<div align="center">

<img src="public/favicon.svg" width="80" height="80" alt="Icon Legend">

# Icon Legend

**Draw your app's icons once. Get them crisp at every size.**

A free icon editor that runs on your own computer. Draw on a pixel grid, check each icon at 16, 20, 24 and 32 px, see it inside real buttons and menus, and download clean SVGs. Claude can draw whole sets in your style, from the app or from your coding agent.

[![License: MIT](https://img.shields.io/badge/license-MIT-2e7d4f)](LICENSE)
![Runs locally](https://img.shields.io/badge/runs-on%20your%20computer-2f6fd1)
![No account needed](https://img.shields.io/badge/account-not%20needed-6b4fd3)
![MCP server](https://img.shields.io/badge/MCP-Claude%20Code%20%C2%B7%20Codex%20%C2%B7%20Cursor-c9006a)
![React 19 + Vite](https://img.shields.io/badge/React%2019-Vite-0f8f8a)

[Quick start](#quick-start) · [Features](#features) · [Set up Claude](#set-up-claude) · [MCP tools](#mcp-tools) · [Guide](#guide) · [Questions](#questions-and-fixes)

</div>

<!-- Screenshot: the Libraries screen. Add one with ![Libraries](docs/screens/libraries.png) -->

## Why

Most icon sets look great at one size and blurry or heavy at the others. Icon Legend keeps a separate drawing for each size, checks every icon against the rest of the set, and shows it where it will actually live. It's for designers and developers who want a small, consistent icon set for their own product, without a design subscription.

Everything is saved in your browser. A database and Claude are optional.

## Features

| | |
| --- | --- |
| **Pixel-grid editor** | Rectangles, circles, lines, stars, hearts and a pen. Combine, cut, mirror, align and match corners. |
| **A drawing per size** | Start at 24 px, then tune the 16 px version so it stays sharp. Keylines and warnings catch soft edges and thin strokes. |
| **Add icons with Claude** | Pick names from 19 starter sets or type your own. Claude draws the first 4 in your style, you keep what's right, then it draws the rest to match. |
| **No repeats, on purpose variations** | Same, near or look-alike names are caught before anything is drawn. Variations like Bell off sit under the original. |
| **Copy between libraries** | ⌘C and ⌘V across libraries, or Copy and Move to library. Repeats are caught and you choose to match the new look or keep the old one. |
| **Style check** | Every icon that's off, furthest first: stroke, corners, edge space, weight, busyness. Fix one or all in one undo step. |
| **Only better versions** | Every new version is scored against your library and judged next to your drawing and its closest icons. Rough ones are held back, and it learns from what you keep. |
| **Theme from your code** | Drop your CSS, Tailwind config or tokens file, or let your agent fill `theme.json`. Preview icons in your own colours, light and dark. |
| **Where icons go** | Which size goes in buttons, tabs and list rows, plus tap area and spacing rules. Ships with every export and over MCP. |
| **Works with your agent** | An MCP server for Claude Code, Codex, Cursor and Claude Desktop, with skills for drawing and theme setup. No API key needed. |
| **Clean export** | SVGs that take the colour of the text around them (`currentColor`), one file or a ZIP per library. PNGs too, at 1x, 2x and 3x in a colour you pick. |

## Quick start

You need [Node.js](https://nodejs.org) 22 or newer and [Git](https://git-scm.com).

```sh
git clone https://github.com/matolks/icon-legend.git
cd icon-legend
npm install
npm run dev
```

Open **http://localhost:5391**. You'll land on the Libraries screen with a **Getting started** card. Press Ctrl+C in the terminal to stop.

> [!TIP]
> Always use the same address. Your browser keeps icons per address, so `localhost:5391` and `127.0.0.1:5391` are two separate places.

### Your first library in four steps

1. **Build library.** Name it and say what it's for ("a budgeting app"), then pick a look and see it on sample icons. The starter sets that fit are marked Suggested.
2. **Pick starting icons.** Tick whole sets or single names, or add your own. Or start empty and draw.
3. **Settle the look.** Claude draws the first 4. Keep the ones that look right and redraw the rest.
4. **Export.** Download SVGs or PNGs, or a library file to load back later.

<!-- Screenshot: the editor with an icon open. ![Editor](docs/screens/editor.png) -->

## Set up Claude

Claude works with Icon Legend in two separate ways. You can set up either, both or neither. **Settings → Agents** has a card for each, with one state (Ready, Needs a step, or Off) and one line saying where things stand.

| | App buttons | Coding agents |
| --- | --- | --- |
| **What it does** | Ask Claude and Add icons draw for you, inside the app | Claude Code or Codex use your libraries while you code |
| **Who calls whom** | The app asks Claude | Your agent calls Icon Legend's tools (MCP) |
| **What you need** | Claude Code signed in, Codex, or an API key | The agent itself. No key. |
| **Quickest setup** | Nothing, if Claude Code is signed in | **Add** next to Claude Code in Settings |

Being signed in to Claude Code covers the app buttons, not the coding agent side. Each needs its own step.

### App buttons

`npm run dev` starts a small helper next to the app. The App buttons card has one row of choices: **Claude Code**, **Codex**, **API key** and **Auto**. One tap switches and checks it. Auto takes your API key if there is one, then Claude Code, then Codex. A choice that can't draw yet is greyed out, and tapping it says why.

| Option | What you need | Cost |
| --- | --- | --- |
| **Claude Code** (recommended) | [Claude Code](https://claude.com/claude-code) installed and signed in | Your Claude plan |
| Codex | The `codex` command: `npm i -g @openai/codex`, then `codex login` | Your ChatGPT plan |
| API key | A key from [platform.claude.com](https://platform.claude.com) in `server/.env` | Pay per use |

**Models.** Each option keeps its own model. The card shows one picker, for the option in use.

| Option | Default | You can pick |
| --- | --- | --- |
| API key | Opus 5.5 (`claude-opus-5-5`) | Sonnet 5.5, Haiku 5.5, Fable 5.2, Fable 5.1, Opus 5, Sonnet 5, Opus 4.8, or any model id |
| Claude Code | Whatever Claude Code is set to | Opus, Sonnet, Haiku or Fable (always the newest), an exact version like `claude-sonnet-5-5`, or any name `claude --model` takes |
| Codex | Whatever Codex is set to | GPT-6.3 Astra, GPT-6.2 Sol, GPT-6.1 Terra, GPT-6 Luna and older ones, or any name `codex --model` takes. Which work can depend on your ChatGPT plan. |

`ICON_AGENT_MODEL` (API key), `ICON_AGENT_CLAUDE_MODEL` and `ICON_AGENT_CODEX_MODEL` in `server/.env` win over the pick. For older setups, `ICON_AGENT_MODEL` still sets Claude Code when nothing else does.

<details>
<summary>More on the helper</summary>

<br>

- For a key, copy `server/.env.example` to `server/.env` and fill in `ANTHROPIC_API_KEY`. The key never reaches the browser.
- Your picks are saved in `.icon-legend/helper.json`. `ICON_AGENT_BACKEND=api`, `claude` or `codex` in `server/.env` wins over it.
- Codex means the `codex` command, not the Codex app on its own.
- The helper looks for `claude` and `codex` on your PATH and where their installers usually put them. Set `ICON_AGENT_CLAUDE_BIN` or `ICON_AGENT_CODEX_BIN` in `server/.env` if yours is elsewhere.
- Everyone uses their own key or sign-in. The helper only runs the command; it never reads your Claude Code or Codex login.
- If the card says Off, the helper isn't running. Start it with `npm run agent` in a second terminal; the card notices on its own.

</details>

### Coding agents

The easiest way is **Settings → Agents → Coding agents**: each agent has one row with its state and one button. **Add** runs that agent's own `mcp add` line for you. **Fix** shows up when an agent was set up from another copy of icon-legend, or the MCP server isn't built here; it removes the old entry with the agent's own `mcp remove`, then adds it again. To do it by hand, run these from the `icon-legend` folder:

**Claude Code**

```sh
npm run mcp:build
claude mcp add --scope user icon-legend -- node "$PWD/server/dist/mcp.mjs" --library "$PWD/my-icons.json"
```

**Codex**

```sh
npm run mcp:build
codex mcp add icon-legend -- node "$PWD/server/dist/mcp.mjs" --library "$PWD/my-icons.json"
```

Or add this to `~/.codex/config.toml`:

```toml
[mcp_servers.icon-legend]
command = "node"
args = ["/path/to/icon-legend/server/dist/mcp.mjs", "--library", "/path/to/icon-legend/my-icons.json"]
```

**Cursor and Claude Desktop**

Add this to `~/.cursor/mcp.json` or `claude_desktop_config.json`, then restart the app:

```json
{
  "mcpServers": {
    "icon-legend": {
      "command": "node",
      "args": ["/path/to/icon-legend/server/dist/mcp.mjs", "--library", "/path/to/icon-legend/my-icons.json"]
    }
  }
}
```

Settings → Agents shows exact lines for your folder, which agents have Icon Legend, and when each last used it.

**Then try asking:**

- "Draw a calendar icon at 24 px and check it."
- "Set up Icon Legend for this app." (reads your colours and sizes into a theme)
- "Which icon size goes in a toolbar button?"
- "Open Icon Legend." (starts the app and gives you the address)

Import `my-icons.json` on the Libraries screen to see an agent's work in the app.

<details>
<summary>Several libraries, skills and sizes</summary>

<br>

- **Several libraries.** Point `--library` at a library file that holds more than one (**Export… → Library file** with several ticked), or use `--libraries /path/to/folder` with one file each. Every tool takes the library by id or name.
- **Skills.** `skills/icon-design` teaches the agent how to draw for your library (also the `draw_icons` prompt). `skills/icon-theme-setup` reads your app into a theme (also the `setup_theme` prompt). `skills/icon-guidelines` holds the craft rules that Material Symbols, SF Symbols, IBM Carbon and Lucide agree on, in our own words, with the check that catches each (also the `icon_guidelines` prompt). For Claude Code, copy them into your app:

  ```sh
  mkdir -p .claude/skills && cp -r /path/to/icon-legend/skills/* .claude/skills/
  ```

  For Codex, add a line to your `AGENTS.md`, like "To draw icons, follow /path/to/icon-legend/skills/icon-design/SKILL.md".
- **The right size.** When the agent adds an icon to your code, it calls `get_usage` with the place (button, tab bar, list row…) and uses that size and its rules instead of guessing.

</details>

## MCP tools

| Area | Tool | What it does |
| --- | --- | --- |
| App | `open_app` | Starts `npm run dev` in the background and gives you the address |
| Libraries | `list_libraries` | Lists libraries with icon counts, sizes and themes |
| | `create_library` | Adds an empty library, optionally with another one's style |
| Icons | `list_icons` | Lists icons, filtered by tag or name |
| | `get_icon` | One icon at one size: shapes, SVG and check results |
| | `view_icon` | A PNG of the icon, enlarged on a pixel grid |
| | `check_names` | Checks names against the library before drawing |
| | `create_icon` | Adds an icon. Refuses repeats; `variant_of` makes a variation |
| | `edit_icon` | Changes an icon with edit ops |
| | `set_icon_info` | Renames an icon or replaces its tags |
| | `list_recipes` | The shapes and edit ops the other tools accept |
| Checks | `check_icon` | Off-canvas ink, edge padding, soft edges, tiny shapes |
| | `export_svgs` | Finished `currentColor` SVGs, every size or one |
| Style | `set_style` | Drawing sizes and stroke widths |
| | `set_look` | Corners, line ends, outline or filled, edge space, detail |
| Themes | `get_theme` | Lists themes, or returns one in full to edit |
| | `set_theme` | Adds or changes a theme |
| | `theme_template` | An empty `theme.json` for an agent to fill |
| | `import_theme` | Reads CSS, Tailwind or tokens files into a theme |
| | `copy_theme` | Copies a theme to another library |
| | `render_theme` | A PNG of an icon in a theme, light and dark |
| Usage | `get_usage` | The size and rules for a place, like a button or tab bar |
| | `set_usage` | Changes which size goes where |

Prompts: `draw_icons` and `setup_theme`.

## Guide

<details>
<summary><b>Libraries</b></summary>

<br>

A library is a set of icons that belong together, like everything for one app. "My icons" is always there and can't be deleted.

- **Build library** takes three steps: name it and say what it's for, pick a look, then pick starting icons from 19 starter sets (Essentials, Media, Files, Travel, Health, Status and more), or none. Every name has its own tick, **Show all names** opens every set, and you can add your own.
- **Import…** adds libraries from a file. If one is already here, you choose to keep both or replace it.
- **Export…** downloads one, several or all libraries as a **library file** (to load back later or elsewhere), or as **SVGs** or **PNGs** in a ZIP, a folder per library.
- **Look** starts from a preset (Clean outline, Soft and rounded, Bold filled, Sharp and thin), then stroke, corners, outline or filled, line ends and detail. Four sample icons show the look as you change it. **Draw samples with Claude** has Claude draw its own four in that look, **Regenerate samples** draws them again, and you can keep them as the library's first icons.
- The menu next to a library's name renames, duplicates or deletes it, and sets the sizes new icons start with.
- **Delete** is on each library card (the × on hover) and in that menu. A library only in this browser goes after one confirm. One in the database asks whether to **Remove from this browser only** (the database keeps it) or **Delete everywhere**, which needs the library's name typed. "My icons" can't be deleted.
- **Load file…** inside a library brings icons in from a library file. You see what's in it and which are already here, and choose whether those get replaced.
- **Copy and paste between libraries.** ⌘C copies the icon you're on (or the selected shapes in the editor), switch library, ⌘V pastes. Icons from another library get the repeat check first (a clash is renamed, or untick it to skip), and you choose **Match** the new library's look or **Keep as drawn**. Shapes pasted on the icon list become a new icon. A copy also goes to the system clipboard as SVG, for other apps.
- **Copy to library…** and **Move to library…** are in each icon's **⋯** menu (on the card and in the editor's list), with the same check. A move takes the icon out of this library (⌘Z brings it back here); the database copy stays until you delete it.

</details>

<details>
<summary><b>Add icons</b></summary>

<br>

**Add icons…** inside a library goes one step at a time:

1. **Names.** Tick names from the starter sets or type your own. **Fill the gaps** suggests icons that usually come with ones you have, like Pause when you have Play.
2. **Look.** Your reference icons start picked. Pick up to four, or drop SVGs from another set you like (they guide this batch only).
3. **First 4.** Claude draws four alone. Keep the ones that look right and redraw the others.
4. **The rest.** Drawn to match the ones you kept, 12 at a time.

Each new icon is checked against the library's style and drawn once more if it comes out off. Tick **Also draw it at … px** to have each size drawn on its own instead of scaled.

</details>

<details>
<summary><b>No repeats, and variations</b></summary>

<br>

Before anything is drawn, Add icons checks each name against the library: the same name, a near one (trash and delete, settings and gear, a typo), or, once drawn, a drawing that looks almost the same. You see what you already have, with **Skip** or **Make anyway**. Agents get the same check over MCP.

To make a variation on purpose, like Bell off or Bell filled, pick **Make variation…** in an icon's **⋯** menu. Claude draws three to pick from, or it starts as a copy. Variations are grouped under the original and the repeat check leaves them alone.

</details>

<details>
<summary><b>Drawing an icon</b></summary>

<br>

Open a library, then click an icon or **New icon**.

| Tool | Key | What it does |
| --- | --- | --- |
| Select | V | Pick, move and resize shapes |
| Edit points | A | Drag the corners and curves of a shape |
| Rectangle | R | Boxes, with rounded corners if you like |
| Ellipse | O | Circles and ovals |
| Shapes | S | Star, heart, polygon and more |
| Line | L | Straight strokes |
| Pen | P | Your own curves |

The panel on the right changes with what's selected. It can **combine** shapes, **cut** one out of another (with a gap if you want), **bridge** two shapes, **mirror** for symmetry, **align** things, and **match corners** so every radius is the same. **Snap to grid** keeps edges on whole pixels. ⌘Z (Ctrl+Z on Windows) undoes anything.

**Sizes.** The strip under the canvas shows the icon at every size it has. **Add size** makes a new drawing for, say, 16 px, starting from the bigger one so you only need to tidy it.

**Guides** shows keylines: the square, circle and rectangles most good icon sets keep to, so a square icon and a round one look the same size. Warnings show when a shape is too small to see, an edge falls between pixels, or ink runs into the edge padding.

</details>

<details>
<summary><b>Ask Claude on one icon</b></summary>

<br>

**Ask Claude** has three modes: **Refine** cleans up what's there (or just the selected shapes), **Generate new** draws it fresh from its name, and **Style tips** says what's off against the library and can redraw it to fit. A direction ("make it rounder") is optional.

**Refine** on a whole icon goes as far as you pick: **Tidy** keeps every shape and only snaps it to the grid and fixes padding and size, **Clean up** keeps the silhouette but traces messy paths more simply and fixes thin bits and gaps, and **Redraw** draws the idea again. Tidy and Clean up are checked against your drawing, and a version that loses its shape is sent back, then left out. Parts drawn as separate shapes keep the gaps between them, so a 16 px icon built from stacked layers keeps its layers. Under the levels, **Parts** lets you refine some parts one at a time while the rest stay put: pick the parts, or press **Name parts** first and Claude names each one by what it draws (top bun, lettuce). After each draft, Claude looks at it enlarged beside your drawing, names up to three things that are off and fixes only those; a fix that breaks a check is dropped. Models that can't take pictures skip that look. Every make and refine also shows Claude two of your own icons (`src/core/fixtures`) as the bar for how much detail a small icon carries.

The three options show under the preview. **Keep this one** puts the picked option in your drawing (⌘Z undoes it), **Try again** draws new options in place of the ones you haven't pinned, **Save as new icon** adds it as a variation, and **Close without saving** leaves the drawing as it was.

**Only better versions are shown.** Each new version gets a style score: how close its stroke weight, ink, gaps, detail, parts, corners, angles and centring sit to your library, measured from your reference icons (or the icons drawn at that size). A version has to score at least about as well as your drawing and reach the library's bar, the score most of your own icons get. A judge then sees it next to your drawing and the three library icons closest to it, and it has to call it better and a fit. Versions that don't make it are held back with the reason, and **Show them anyway** brings them up. Tidy refines skip this, since they only snap what's there.

**It learns from your picks.** Each **Keep this one** records the option you kept against the ones you passed over, and **Try again** records what you turned down. After a few picks the score weighs what you care about more, and the judge is told what you tend to keep ("keeps versions with more detail"). Picks stay in this browser, per library.

**Craft checks.** Besides stroke, padding and soft edges, the checks flag a round edge that stops exactly on a flat edge's line (it looks short, so let it pass by half a pixel), a slight kink where a curve should flow through a point, ink that leans to one side, and, on Claude's drafts, a main shape off its keyline (a circle 20 across at 24, a square 18). `skills/icon-guidelines` says where each rule comes from.

**Refine several…** on the library page refines up to 12 icons together. Each one sees the others, so they come back matching in stroke, corners, size and detail. Pick one option per icon or leave it as it is; **Keep** applies them all as one undo step.

**Drawn as** sets an icon to **Outline** or **Filled**. It's read from the drawing unless you pick one, so a filled icon in an outline library stays filled. Filled icons are drawn as solid silhouettes, with details cut out and gaps at least 1.5 px at 24. Separate things that touch, like an arm against a boulder, keep a gap round the one in front. Filled isn't an outline icon filled in: the outer edge becomes the solid and the lines inside it become cut-outs. Switching an outline icon or library to Filled converts it that way, and a filled draft from Claude that loses the detail its source had is sent back as a blob. Claude gets the shapes, the same drawing as SVG, and a picture of it, including through Claude Code and Codex.

You always get three options to step through beside **Current**, your drawing, which always stays. Press **Keep** under the ones you like and ask again: only the others are redrawn. Nothing changes until you press **Use this** (one undo step) or **Keep as new icon**, which adds it as a variation.

</details>

<details>
<summary><b>Style and Style check</b></summary>

<br>

**Style…** in a library's menu sets its look: stroke at each size, corner radius, line ends and joins, outline or filled, clear space at the edge, and how much detail Claude draws. **Notes for Claude** holds what the library is for and your own words on the look ("friendly, no text inside icons"); Claude gets them with every drawing. **Presets** set the main look in one click. A grid shows a dozen of the library's own icons before and after, and **Other samples** shows the next dozen. **Redraw 4 with Claude** has Claude redraw the first few in the new look; tick **Use Claude's redraws** to keep them when you apply. **Apply to library** brings every icon in line as one undo step; **New icons only** leaves them as they are. **Lock style** keeps the look fixed, and agents can't change it over MCP.

**Reference icons.** Mark up to four icons that show the style best with **★ Reference**. Claude sees them with every new drawing, refine and redraw.

**Style check** shows how many icons fit and lists the ones that don't, furthest off first. Filter by problem: a different stroke, too close to the edge, other corners, filled in an outline set, off the keyline, much heavier or lighter than your references, or far busier than the rest. **Fix** shows the result before you take it, and **Fix all** does the ones shown in one undo step. **Fine as is** takes an icon off the list until something new about it is off.

</details>

<details>
<summary><b>Preview and themes</b></summary>

<br>

The **Preview** tab shows icons where they'll live:

- **Scenes:** a tab bar, toolbar, list and buttons, light and dark side by side.
- **Set check:** a few icons in a row at every size, so one that's heavier stands out.
- **Audit:** every icon in every place, with "Only problems".

A **theme** is your app's look: colours for light and dark, corner radius, font, and which size each kind of icon uses (xs 12, sm 16, md 20, lg 24, xl 32 px by default). **New from your code** reads it from your app:

- **Drop or paste your files:** `globals.css` or `app.css` (custom properties, a Tailwind v4 `@theme` block, SCSS variables), `tailwind.config`, or a design-tokens `.json`. Nothing is run and nothing leaves the browser.
- **Or let your agent do it:** **Copy prompt** gives you a prompt for Claude Code, Codex or Cursor that fills in `theme.json`. With MCP connected, the agent saves it straight to the library.

You see what was found and where, a live preview and any contrast problems before you save. **Edit by hand** opens the full form, where **Build palette** makes both palettes from one brand colour.

</details>

<details>
<summary><b>Where icons go in your app</b></summary>

<br>

Each library says how apps should place its icons. Set it under **Where icons go** in the Style panel.

| Place | Size role |
| --- | --- |
| Badges and tags | xs |
| Inline with text, list rows and menus, inputs | sm |
| Buttons, toolbars | md |
| Tab bars and navigation, page headers | lg |
| Empty states and tiles | xl |

The px for each role come from the theme. The guide also holds a few rules you can change: icon-only buttons get a tap area of at least 44 × 44 px, 8 px between an icon and its label, colour through `currentColor` with at least 3:1 contrast, a visible label unless the meaning is obvious, and how a selected tab looks. It ships as `usage.md` in every SVG ZIP and as `get_usage` over MCP.

</details>

<details>
<summary><b>Tags and export</b></summary>

<br>

**Tags** group icons, like "navigation" or "files". Click a tag, then click icons to add or remove it. The library page filters by tag, name and file size.

**Export** in a library downloads the icons you pick, at every size or one, as SVG files or a ZIP with `usage.md`. Switch **Format** to PNG for transparent PNGs at 1x, 2x and 3x of each size (`home-24.png`, `home-24@2x.png`, `home-24@3x.png`). A PNG can't follow the text colour, so pick one: the theme's icon colour (default), black, white or your own. SVG stays the default. To move a whole library, use Export on the Libraries screen.

</details>

<details>
<summary><b>How Claude draws icons</b></summary>

<br>

Claude draws the same way from the app's buttons and from a coding agent.

1. **It looks at your library first:** reference icons, notes for Claude, and the library's stroke, corners, line ends, outline or filled, and clear space.
2. **It follows a few design rules:**
   - One idea per icon, using the picture most people know: a house for home, a magnifier for search.
   - As little detail as still reads. At 16 px, a few big parts.
   - A gap of at least one stroke between parts.
   - Size and center by eye. A circle needs to be a little bigger than a square to look the same size.
   - Straight lines, whole arcs and angles in 15° steps.
   - The same stroke, corners, line ends and fill as the rest of the set.
3. **Each drawing is checked** against the library's style. If it's off, Claude draws it once more and the better one is kept.
4. **Other sizes are scaled** from the main drawing, unless you ask for each size drawn on its own.
5. **Nothing joins the library** until you keep it.

The rules live in `server/prompt.ts` if you want to change them.

</details>

<details>
<summary><b>Database: keep your icons in Supabase</b></summary>

<br>

Your icons live in your browser. Connect a free [Supabase](https://supabase.com) project for a backup, or the same libraries on another computer.

1. Make a project on supabase.com.
2. Open **Settings → Database → Connect database**.
3. Paste your **project URL** and **publishable key** (Project Settings → API). Never the secret or `service_role` key; the app refuses it.
4. **Copy** the setup SQL, open the **SQL editor** link, paste it and Run. It's `supabase/schema.sql` and safe to run more than once.
5. Press **Check setup**. It says what's missing, if anything.

Once connected, Export shows how many icons aren't stored yet, with **Add**, and libraries in the database show up on the Libraries screen. You can also put `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in a `.env` file.

</details>

## Questions and fixes

<details>
<summary><b>My icons are gone</b></summary>

<br>

They're almost certainly still in your browser, under another address. Older versions ran on `localhost:5173`. Open it with `npm run dev:app -- --port 5173`, use **Export…** to download a library file, then open `localhost:5391` and **Import…** it.

</details>

<details>
<summary><b>The App buttons card says Off</b></summary>

<br>

The helper isn't running. Start the app with `npm run dev` (not `npm run dev:app`), or run `npm run agent` in a second terminal. If it says port 5392 is taken, another copy is still running; close it first. If it's running but nothing can draw, the card names the one step left, like **Use Claude Code**.

</details>

<details>
<summary><b>My coding agent doesn't see Icon Legend</b></summary>

<br>

Open a new session after adding it; agents load MCP servers when they start. In Claude Code, ask it to list Icon Legend's tools. Settings → Agents shows whether it's added and when it last connected.

</details>

<details>
<summary><b>Check setup says the database isn't ready</b></summary>

<br>

It names what's missing. Usually the setup SQL hasn't been run, or ran on a different project. If it says the key is wrong, use the **publishable** key, not the secret one.

</details>

<details>
<summary><b>On a Mac, git says a file changed that I never touched</b></summary>

<br>

An older version had two files whose names differed only by capital letters, which macOS treats as the same file. Get the current version with `git fetch && git reset --hard origin/main`. This throws away changes to the code itself; your icons are safe in the browser.

</details>

## Privacy

- Your icons stay in your browser unless you connect your own database.
- API keys live only in `server/.env` and are never sent to the browser.
- The Supabase key stored in the browser is the publishable one, made to be public.
- Nothing is sent anywhere unless you press a Claude button, and then only to the option you set up.
- Settings → Agents reads each coding agent's config file only to look for Icon Legend, and changes one only when you press **Add**, through that agent's own `mcp add` command. Nothing from those files leaves your computer. Which agents connected is kept in `.icon-legend/`, which git ignores.

## For developers

| Script | What it does |
| --- | --- |
| `npm run dev` | App on port 5391 plus the helper on 5392 |
| `npm run dev:app` | Just the app |
| `npm run agent` | Just the helper |
| `npm test` | Tests (Vitest) |
| `npm run build` | Type check and production build |
| `npm run mcp:build` | Builds the helper and MCP server into `server/dist` |
| `npm run mark` | Redraws the app's own mark into `docs/mark` |

```
src/            the app (React)
  core/         shapes, geometry, booleans, checks, export, themes, edit ops
server/         the local helper and its Claude, Claude Code and Codex backends
  mcp/          the MCP server
skills/         skills for coding agents: drawing icons, craft guidelines and theme setup
supabase/       schema.sql for the optional database
scripts/        dev runner and one-off tools
docs/mark/      the app mark as SVG and as a library file
```

Claude's answers are lists of JSON edit ops (`src/core/ops.ts`), applied with the editor's own geometry and checked before you see them. The MCP tools use the same ops. People come from the `figure` shape, filled or as a stick figure, in poses like walk, push and sit, the `separate` op cuts a gap round a part that sits in front of another, `wave` makes an edge wavy, `offset` grows or shrinks a part by a set amount, `knockout` cuts one shape out of another with a gap, and `label` names a part.

## License

[MIT](LICENSE) © 2026 Vince Matolka

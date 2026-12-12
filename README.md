<div align="center">

<img src="public/favicon.svg" width="72" height="72" alt="Icon Legend">

# Icon Legend

**Draw your app's icons once. Get them crisp at every size.**

A free icon editor that runs on your own computer. Draw an icon, check it at 16, 20, 24 or 32 pixels, see it inside real buttons and menus, and download clean SVG files. Claude can help you draw, if you want it to.

[![License: MIT](https://img.shields.io/badge/license-MIT-2e7d4f)](LICENSE)
![Runs locally](https://img.shields.io/badge/runs-on%20your%20computer-2f6fd1)
![No account needed](https://img.shields.io/badge/account-not%20needed-6b4fd3)
![React 19 + Vite](https://img.shields.io/badge/React%2019-Vite-0f8f8a)

</div>

<!-- Screenshot: the Libraries screen. Add one with ![Libraries](docs/screens/libraries.png) -->

## Contents

- [What it is](#what-it-is)
- [Quick start](#quick-start)
- [How to use it](#how-to-use-it)
- [Optional extras](#optional-extras)
- [Questions and fixes](#questions-and-fixes)
- [Privacy](#privacy)
- [For developers](#for-developers)
- [License](#license)

## What it is

Most icon sets look great at one size and blurry or heavy at the others. Icon Legend is built around that problem.

- **You draw on a pixel grid** with simple shapes: rectangles, circles, lines, stars, hearts and a pen.
- **Every icon has a drawing per size.** Start at 24 px, then tune the 16 px version so it stays sharp.
- **Guides check your work.** Keylines show the safe area, and warnings point out strokes that are too thin or shapes that touch the edge.
- **Preview shows it in place:** a tab bar, toolbar, list row and buttons, in light and dark, using your own app's colours.
- **Export gives you plain SVGs** that take the colour of the text around them (`currentColor`), so one file works anywhere.

It's for designers and developers who want a small, consistent icon set for their own product, without a design subscription. Everything is saved in your browser. A database and the Claude buttons are optional.

## Quick start

You need [Node.js](https://nodejs.org) 22 or newer (the "LTS" download is fine) and [Git](https://git-scm.com).

```sh
git clone https://github.com/matolks/icon-legend.git
cd icon-legend
npm install
npm run dev
```

Then open **http://localhost:5391** in your browser. You'll land on the Libraries screen with a "Getting started" card. Press Ctrl+C in the terminal to stop.

> [!TIP]
> Always use the same address. Your browser keeps icons per address, so `localhost:5391` and `127.0.0.1:5391` are two separate places.

<!-- Screenshot: the editor with an icon open. ![Editor](docs/screens/editor.png) -->

## How to use it

### Libraries

A library is a set of icons that belong together, like everything for one app. The first screen lists them.

- **Build library** takes two steps: name it and say what it's for, then pick starting icons from starter sets, or none. There are 19 sets of names like Essentials (about 60 everyday icons), Media, Files, Travel, Health or Status, most with 30 to 45 names. Every name has its own tick. A set's box picks all of it or none (a dash means some), **Show all names** opens every set at once, and you can add your own. Claude draws them in the new library's style. "My icons" is always there and can't be deleted.
- **Add icons…** inside a library does the same for the one you have, in four steps: **Names**, **Look**, **First 4**, **The rest**.
- Tell a new library what it's for ("a budgeting app") and the sets that fit are marked **Suggested** and listed first. **Fill the gaps** lists icons that usually come with ones you have, like Pause when you have Play. Claude draws the first 4 from your reference icons so you can settle the look, then the rest 12 at a time.
- **Import…** adds libraries from a file. If one is already here, you choose to keep both or replace it.
- **Export…** downloads one, several or all libraries, either as a **library file** (everything, to load back later or on another computer) or as **SVGs** in a ZIP, a folder per library.
- Inside a library, the menu next to its name renames, duplicates or deletes it, and sets the sizes new icons start with.
- **Style…** in that menu sets the library's look: stroke at each size, corner radius, line ends and joins, outline or filled, clear space at the edge, and how much detail Claude draws. **Notes for Claude** holds what the library is for and your own words on the look ("friendly, no text inside icons"); Claude gets them with every drawing, here and over MCP. A grid shows a dozen icons before and after. **Apply to library** brings every icon in line as one undo step and lists any worth a look; **New icons only** leaves them as they are. After **Refine** or **Style tips** in Ask Claude, you can take the new icon's look for the whole library the same way.
- **Lock style** in the Style panel keeps the look as it is once you're happy with it. While it's locked, changes go only through the Style panel, with its before and after preview, and agents can't change it over MCP.
- **Style check** next to **Add icons…** shows how many icons fit and how many are off (the count is on its button), and lists the ones that don't fit, furthest off first. Filter by kind of problem to fix one thing at a time: a different stroke, too close to the edge, other corners, filled in an outline set, off the keyline, much heavier or lighter than your reference icons (or the typical icon, before you've marked any), or far busier than the rest. Each fixable one shows how it looks after **Fix**, and **Fix all** does the ones shown in one undo step; size, weight and busy ones need a redraw, and **Open** takes you there. **Fine as is** takes an icon off the list until something new about it is off. The same check shows for the open icon in the panel on the right, with **Fix to style**.
- **Load file…** brings icons in from a library file: drop it in, see what's in it and which are already here, and choose whether those get replaced. One undo step.
- **No repeats.** Before anything is drawn, Add icons checks each name against the library: the same name, a near one (trash and delete, settings and gear, a typo) or, once drawn, a drawing that looks almost the same. You see what you already have, with **Skip** or **Make anyway**. Agents get the same check over MCP.
- **Variations** on purpose: the branch button next to an icon in the editor's list makes one, like Bell off or Bell filled. Claude draws three to pick from, or it starts as a copy. Variations are grouped under the original and the repeat check leaves them alone.
- **Reference icons**: mark up to four icons that show the style best, from the Style check or with **★ Reference** on an icon. Claude sees them with every new drawing, refine and redraw, so new icons match them.

### Drawing an icon

Open a library, then click an icon or **New icon**. The tools are on the left:

| Tool | Key | What it does |
| --- | --- | --- |
| Select | V | Pick, move and resize shapes |
| Edit points | A | Drag the corners and curves of a shape |
| Rectangle | R | Boxes, with rounded corners if you like |
| Ellipse | O | Circles and ovals |
| Shapes | S | Star, heart, polygon and more |
| Line | L | Straight strokes |
| Pen | P | Your own curves |

The panel on the right changes with what's selected. It can **combine** shapes, **cut** one out of another (with a gap if you want), **bridge** two shapes, **mirror** for symmetry, **align** things, and **match corners** so every radius is the same. Turn on **Snap to grid** to keep edges on whole pixels. ⌘Z (Ctrl+Z on Windows) undoes anything.

### Sizes

The strip under the canvas shows your icon at every size it has. **Add size** makes a new drawing for, say, 16 px, starting from the bigger one so you only need to tidy it. Each size is its own drawing, which is what keeps small icons sharp.

### Guides

**Guides** overlays keylines: the square, circle and rectangles that most good icon sets keep to, so a square icon and a round one look the same size. Warnings show up in the panel when a shape is too small to see, an edge falls between pixels and will look soft, or ink runs into the edge padding.

### Preview and themes

The **Preview** tab shows your icons where they'll live:

- **Scenes:** the open icon in a tab bar, toolbar, list and buttons, light and dark side by side.
- **Set check:** a few icons in one row at every size, so one that's heavier than the rest stands out.
- **Audit:** every icon in every place, with "Only problems" to see just the ones that need work.

A **theme** is your app's look: colours for light and dark, corner radius, font, and which size each kind of icon uses.

| Role | Default | Used for |
| --- | --- | --- |
| xs | 12 px | Badges, tiny labels |
| sm | 16 px | Next to body text, list rows, menus |
| md | 20 px | Buttons, inputs, toolbars |
| lg | 24 px | Tab bars, headers |
| xl | 32 px | Tiles, empty states |

You don't set a theme by hand. **New from your code** reads it from your app:

- **Drop or paste your files:** `globals.css` or `app.css` (custom properties, a Tailwind v4 `@theme` block, or SCSS variables), `tailwind.config`, a design-tokens `.json`, or several at once. Nothing is run and nothing leaves the browser.
- **Or let your coding agent do it:** **Copy prompt** gives you a prompt for Claude Code, Codex or Cursor. It reads your repo and fills in `theme.json` (**Download theme.json** gets the empty file); drop the result back in. With the MCP server connected, the agent saves it straight to the library.

You then see what was found and where it came from, what kept the default, a live preview and any contrast problems, before you save. **Edit by hand** opens the full form, where **Build palette** makes both palettes from one brand colour. Each library keeps its own themes; **Duplicate and tweak** starts from one you have, and **Copy to…** puts a copy in another library.

### Tags

Tags group icons, like "navigation" or "files". Click a tag, then click icons to add or remove it. The library page filters by tag, name and file size.

### Export

**Export** in a library downloads the icons you pick, at every size or just one, as SVG files (one icon) or a ZIP (several). A ZIP also holds `usage.md`, which says which size goes where (see below). To move a whole library, use Export on the Libraries screen instead.

### Where icons go in your app

Each library says how the apps that use it should place its icons. Set it under **Where icons go** in the Style panel. The defaults:

| Place | Size role |
| --- | --- |
| Badges and tags | xs |
| Inline with text, list rows and menus, inputs | sm |
| Buttons, toolbars | md |
| Tab bars and navigation, page headers | lg |
| Empty states and tiles | xl |

The px for each role come from the theme (Preview), so changing the theme moves every place with it. The guide also holds a few rules: icon-only buttons get a tap area of at least 44 × 44 px, 8 px between an icon and its label with the icon centred on the text, colour through `currentColor` with at least 3:1 contrast, a visible label unless the meaning is obvious (and an accessible name when there isn't one), and how a selected tab looks (filled icon in the accent colour by default). You can change the sizes, tap area, gap and selected look, and add your own notes.

It travels with the library: `usage.md` in the SVG ZIP, and `get_usage` over MCP, so a coding agent placing an icon asks for the place ("button") and gets the size and rules instead of guessing.

### How Claude draws icons

Claude draws the same way whether you use the buttons in the app or a coding agent over MCP.

1. **It looks at your library first:** your reference icons (mark up to four with **Use as reference** in Style check), your notes for Claude in the Style panel (what the library is for and how it should look), and the library's stroke, corners, line ends, outline or filled, and clear space.
2. **It follows a few design rules**, gathered from icon design guides:
   - One idea per icon, using the picture most people already know: a house for home, a magnifier for search, a gear for settings.
   - As little detail as still reads. At 16 px, a few big parts.
   - A gap of at least one stroke between parts, so they don't blur together.
   - Size and center by eye. A circle needs to be a little bigger than a square to look the same size, and a play triangle sits slightly right of the middle.
   - Straight lines, whole arcs and angles in 15° steps.
   - The same stroke, corners, line ends and fill as the rest of the set.
3. **Each new drawing is checked** against the library's style: weight, clear space, corners, outline or filled, keyline and how busy it is. If it's off, Claude draws it once more with what was off, and the better one is kept. Anything still off shows on the icon.
4. **Other sizes are scaled** from the main drawing, unless you tick **Also draw it at … px** in Add icons, which draws each size on its own.
5. **Nothing joins the library** until you keep it.

Coding agents get the same steps in the `icon-design` skill (the `draw_icons` prompt), plus checking each icon at real size with `view_icon` and fixing what `check_icon` finds. The rules live in `server/prompt.ts` if you want to change them.

## Optional extras

None of these are needed to draw, preview and export. The **Getting started** card on the Libraries screen walks through them, and the gear (Settings) opens each one.

<details>
<summary><b>Database: keep your icons in Supabase</b></summary>

<br>

Your icons live in your browser. Connect a free [Supabase](https://supabase.com) project if you want a backup, or the same libraries on another computer.

1. Make a project on supabase.com.
2. In Icon Legend, open **Settings → Database → Connect database**.
3. Paste your **project URL** and **publishable key** (Supabase shows both under Project Settings → API). Never paste the secret or `service_role` key; the app refuses it.
4. Press **Copy** on the setup SQL, open the **SQL editor** link, paste it and press Run. The same file is `supabase/schema.sql`, and it's safe to run more than once.
5. Press **Check setup**. It tells you if anything is missing and what to rerun.

Once connected, each icon can be stored from Export (the library page says how many aren't in the database yet, with **Add**), and libraries in the database show up on the Libraries screen to open. You can also put `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in a `.env` file instead of using Settings.

</details>

<details>
<summary><b>Claude buttons: Ask Claude, Add icons, Suggest tags</b></summary>

<br>

Some buttons ask Claude to help. **Ask Claude** on an icon has three: **Refine** cleans up what's there (or just the selected shapes), **Generate new** draws it fresh from its name, and **Style tips** says what's off against the library and can redraw it to fit. A direction ("make it rounder") is optional, under **+ Add a direction**. Other buttons make a set of icons from a list of names, or suggest tags. They go through a small helper that `npm run dev` starts for you. It uses the first of these it finds on your computer, or the one you pick in Settings → Agents:

| Option | What you need | Cost |
| --- | --- | --- |
| API key | A key from [platform.claude.com](https://platform.claude.com) in `server/.env` | Pay per use |
| Claude Code | [Claude Code](https://claude.com/claude-code) installed and signed in | Your Claude plan |
| Codex | Codex CLI installed and signed in | Your ChatGPT plan |

For a key, copy `server/.env.example` to `server/.env` and fill in `ANTHROPIC_API_KEY`. To pick one yourself, open **Change who draws** on the **App buttons** card in Settings → Agents (Claude Code, Auto, API key or Codex); the pick is saved in `.icon-legend/helper.json`. `ICON_AGENT_BACKEND=api`, `claude` or `codex` in `server/.env` still works and wins over the pick.

Codex here means the `codex` command, not the Codex app on its own. Install it with `npm i -g @openai/codex` and run `codex login`. The helper looks for `claude` and `codex` on your PATH and where their installers usually put them; set `ICON_AGENT_CLAUDE_BIN` or `ICON_AGENT_CODEX_BIN` in `server/.env` if yours is somewhere else.

Everyone who downloads Icon Legend uses their own key or their own sign-in. Nothing is shared. The helper only runs the command; it never reads your Claude Code or Codex login. Settings → Agents shows which one is in use.

**Add icons** goes one step at a time: the names (every starter set, each name ticked one by one, plus your own), the look Claude matches (your reference icons start picked; pick up to four, or drop SVGs from another set you like, which guide that batch only), then the first 4 drawn alone. Keep the ones that look right and redraw the others; the rest are drawn to match the ones you kept, 12 at a time. Each new icon is checked against the library's style and drawn once more if it comes out off. Tick **Also draw it at 24 px** (or your other sizes) to have each size drawn on its own instead of scaled.

Claude never changes an icon behind your back. Ask Claude always brings three options to step through with the arrow keys beside **Current**, your drawing, which always stays. Press **Keep** under the ones you like and ask again: only the others are redrawn, in place. Nothing changes until you press **Use this** (one undo step) or **Keep as new icon**, which adds it as a variation and leaves the original as it was; **Discard** drops them.

</details>

<details>
<summary><b>Use it from Claude Code or Codex (MCP)</b></summary>

<br>

Icon Legend can also be a tool your coding agent uses directly, working on a library file. No API key is needed for this: the agent does the thinking.

```sh
npm run mcp:build
claude mcp add --scope user icon-legend -- node "$PWD/server/dist/mcp.mjs" --library "$PWD/my-icons.json"
codex mcp add icon-legend -- node "$PWD/server/dist/mcp.mjs" --library "$PWD/my-icons.json"
```

Run whichever line matches your agent, from the `icon-legend` folder. Then ask it things like "draw a calendar icon at 24 px and check it". Import `my-icons.json` on the Libraries screen to see the results in the app.

**Settings → Agents** has two cards, laid out the same way. Each says what it's for, shows one state (Ready, Needs a step, or Off), and lists only the steps left, with the next one as a button. **App buttons** is the app asking Claude Code, Codex or your key to draw; if the helper isn't running it says so and notices on its own once you start it. **Coding agents** is the other way round: your agent calling Icon Legend's tools. Being signed in to Claude Code covers the first, not the second. It recommends Claude Code (or Codex if that's all you have): **Add to Claude Code** runs that agent's own `mcp add` line for you, then it re-checks and tells you to open a new session. Codex, Cursor and Claude Desktop sit under **Other agents**, each with its exact line or config block for this folder, and **How this works** has the by-hand commands. Apart from the **Add** buttons, which run the agent's own command, the app only reads those config files.

**Several libraries.** The file can hold more than one library: use **Export… → Library file** with several ticked, and point `--library` at it. Or use `--libraries /path/to/folder` for a folder with one library file each. The agent lists them with `list_libraries`, and every tool takes the library by id or name.

**Match your own app.** From your app's folder, ask your agent to "set up Icon Legend for this app". It first asks which library to set up (or offers to make one), then reads your colours, corner radius, font and how big your icons are today, fills in the theme template, shows you what it found, and saves it to that library once you say yes. For Claude Code, copy the skill in first:

```sh
mkdir -p .claude/skills && cp -r /path/to/icon-legend/skills/icon-theme-setup .claude/skills/
```

For Codex, add a line to your `AGENTS.md`: "To set up icons, follow /path/to/icon-legend/skills/icon-theme-setup/SKILL.md".

**Draw icons that fit.** The `icon-design` skill (also the `draw_icons` prompt) tells the agent how to draw for your library: look at the reference icons and notes, use the picture most people know, keep detail low and gaps open, check each icon at real size and fix what `check_icon` finds. Copy it in the same way as the setup skill.

**Use the right size.** When the agent adds an icon to your app's code, it calls `get_usage` with the place (button, tab bar, list row…) and uses that size and its rules. The setup skill also reads how your app sizes icons today and offers to save any differences with `set_usage`.

When you're set up, ask the agent to "open Icon Legend": `open_app` starts `npm run dev` in the background and gives you the address.

Tools it offers: `open_app`, `list_libraries`, `create_library`, `copy_theme`, `list_icons`, `get_icon`, `view_icon`, `create_icon` (refuses repeats; `variant_of` makes a variation), `check_names`, `edit_icon`, `set_icon_info`, `check_icon`, `export_svgs`, `list_recipes`, `get_theme`, `set_theme`, `theme_template`, `import_theme`, `set_style`, `set_look`, `get_usage`, `set_usage` and `render_theme`.

</details>

## Questions and fixes

<details>
<summary><b>My icons are gone</b></summary>

<br>

They're almost certainly still in your browser, under another address. Browsers keep data per address, and older versions ran on `localhost:5173`. Open the old address with `npm run dev:app -- --port 5173`, use **Export…** to download a library file, then open `localhost:5391` and **Import…** it.

</details>

<details>
<summary><b>Check setup says the database isn't ready</b></summary>

<br>

It names what's missing. Usually the setup SQL hasn't been run yet, or ran on a different project: copy it from Settings again, run it in that project's SQL editor and press Check setup. If it says the key is wrong, use the **publishable** key, not the secret one.

</details>

<details>
<summary><b>The Claude buttons say "Not running"</b></summary>

<br>

The helper isn't running, or found nothing to use. Start the app with `npm run dev` (not `npm run dev:app`), then check the terminal: it says which option it picked or what's missing. Add a key to `server/.env`, or install and sign in to Claude Code or Codex, and restart. If it says port 5392 is taken, another copy is still running; close it first.

</details>

<details>
<summary><b>On a Mac, git says a file is changed that I never touched</b></summary>

<br>

An older version had two files whose names differed only by capital letters, which macOS treats as the same file. Get the current version with `git fetch && git reset --hard origin/main`. This throws away changes you made to the code itself (your icons are safe in the browser).

</details>

## Privacy

- Your icons stay in your browser unless you connect your own database.
- API keys live only in `server/.env` on your computer and are never sent to the browser.
- The Supabase key stored in the browser is the publishable one, made to be public.
- Nothing is sent anywhere unless you press a Claude button, and then only to the option you set up.
- Settings → Agents reads each coding agent's config file on your computer only to look for Icon Legend among its MCP servers, and changes one only when you press **Add**, through that agent's own `mcp add` command. Nothing from those files leaves your computer. Which agents connected is kept in `.icon-legend/` in this folder, which git ignores.

## For developers

<details>
<summary><b>Scripts and project layout</b></summary>

<br>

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
skills/         skills for coding agents: theme setup and drawing icons
supabase/       schema.sql for the optional database
scripts/        dev runner and one-off tools
docs/mark/      the app mark as SVG and as a library file
```

Claude's answers are lists of JSON edit ops (`src/core/ops.ts`), applied with the editor's own geometry and checked before you see them. The MCP tools use the same ops.

</details>

## License

[MIT](LICENSE) © 2026 Vince Matolka

# Icon Legend

A vector editor for small UI icons. You draw each icon once and it follows you to every size, with keyline guides, live booleans and a preview of how it sits in real UI. Exports are `currentColor` SVGs.

## Run it

```sh
npm install
npm run dev        # http://localhost:5391, starts the Claude helper too
npm test
```

Icons live in your browser (localStorage), one library per key. The app opens on Libraries: open one to see its icons and make new ones. "My icons" is the default library and can't be deleted. Inside a library, the menu by its name switches, adds, renames and deletes libraries, and sets the sizes and strokes new icons get. "Save library file" and "Load…" move a library between browsers or ports.

## Themes and sizes

The Preview tab opens on Scenes: the open icon in a tab bar, toolbar, list row, buttons and small marks, light and dark side by side. Set check puts 2 to 6 icons in one row at every size, so uneven strokes stand out. Audit is every icon in every place, with "Only problems" (stretched or failing a guide check) and "One column per size". Clicking an icon in any of them opens the drawing that size uses. It all uses a theme of yours. Each library keeps its own themes: light and dark colours, card radius, font, and an icon size for each role:

| Role | Default | For |
| --- | --- | --- |
| xs | 12 | badges, inline with small text |
| sm | 16 | body text, list rows, menus |
| md | 20 | buttons, inputs, toolbars |
| lg | 24 | tab bars, headers, navigation |
| xl | 32 | tiles, empty states |

Places in the preview ask for a role, not a number, so changing a theme's sizes moves every place with it. Each place shows the library drawing nearest its size and flags anything stretched more than 25%. The defaults come from the library's own sizes. "Import" reads a theme from pasted CSS variables (shadcn style `:root` and `.dark` blocks work) or a JSON tokens file, with no AI.

## Supabase (optional)

The app works fully without a database. Connect one to sync and back up your libraries.

Open Settings (the gear next to Export) and press Connect database. It walks you through three steps: paste the project URL and publishable key (kept in the browser), run the schema in your project's SQL editor (Settings shows it with a Copy button and a link to the editor), then Check setup, which says which tables or permissions are missing and what to rerun. Or put `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env`. The browser connection wins when both are set. Once connected, Settings shows the host with Test and Disconnect, and lists the libraries in the database to import. `supabase/schema.sql` sets up the icons and libraries tables, open access for the publishable key, and rate limits. It's safe to run again, and on a database set up from the older split files it keeps every row and puts existing icons in "My icons". Library settings and your themes live in the `libraries.style` column. Never use the service key in the app.

Deleting a library from the database takes its icons with it, and the app asks first. "My icons" can't be deleted.

`scripts/one-off/move-supabase-icons.mjs` moves icons saved before libraries existed into a library of their own. It's a dry run unless you pass `--apply`, and backs everything up first. Delete it once you've used it.

## Claude helpers (optional)

Asking Claude to edit a selection, draw new versions, make icons from a list of names or tidy tags goes through a small local helper, so no key ever reaches the browser. `npm run dev` starts it with the app; `npm run agent` runs it alone (http://127.0.0.1:5392, proxied at /api).

The helper uses the first of these it finds:

1. **API key:** `ANTHROPIC_API_KEY` in `server/.env` (`cp server/.env.example server/.env`).
2. **Claude Code:** if it's installed and signed in, the helper runs `claude -p` in the background on your plan.
3. **Codex:** the same, with `codex exec`.

Set `ICON_AGENT_BACKEND=api`, `claude` or `codex` in `server/.env` to pick one. The helper only calls the command; it never reads their credentials. Using your own Claude Code or Codex sign-in is for your own machine: anyone you share the app with uses their own tools or key. The command-line tools get the shapes as text, without the picture the API gets, so their drawings may need another round more often.

Every answer is a list of JSON edit ops (`src/core/ops.ts`), applied with the editor's own geometry and checked before you see it. Nothing changes until you press Use it, Replace or Add, and each lands as one undo step.

## MCP server

The same ops and checks, for Claude Code or any MCP client, working on a library file:

```sh
npm run mcp:build
claude mcp add icon-legend -- node "$PWD/server/dist/mcp.mjs" --library "$PWD/my-icons.json"
codex mcp add icon-legend -- node "$PWD/server/dist/mcp.mjs" --library "$PWD/my-icons.json"
```

Tools: `list_icons`, `get_icon`, `view_icon` (PNG), `create_icon`, `edit_icon`, `set_icon_info`, `check_icon`, `export_svgs`, `list_recipes`, plus `get_theme`, `set_theme`, `set_style` and `render_theme` (PNG of an icon in a theme, light and dark). Load the same file in the app with "Load…" to see the results.

No API key is needed here: the coding agent does the thinking, and the tools are plain code.

### Match your own app

Run this from your app's repo so the agent can read it. The server offers a `setup_theme` prompt, and the same steps ship as a skill in `skills/icon-theme-setup/SKILL.md`. The agent reads your CSS variables, Tailwind config or tokens, how icons are sized in your code and the icon set you use now, proposes a theme and style, waits for your yes, saves them, then checks its work with `render_theme`.

- **Claude Code:** copy the skill into your app with `mkdir -p .claude/skills && cp -r /path/to/icon-legend/skills/icon-theme-setup .claude/skills/`, then ask "set up Icon Legend for this app". Or use the server's prompt from the `/` menu.
- **Codex and other agents:** point them at the skill file, for example a line in your `AGENTS.md`: "To set up icons, follow /path/to/icon-legend/skills/icon-theme-setup/SKILL.md".

# Icon Legend

A vector editor for small UI icons. You draw each icon once and it follows you to every size, with keyline guides, live booleans and a preview of how it sits in real UI. Exports are `currentColor` SVGs.

## Run it

```sh
npm install
npm run dev        # http://localhost:5391
npm test
```

Icons live in your browser (localStorage), one library per key. Home's library menu switches, adds, renames and deletes libraries, and sets the sizes and strokes new icons get. "Save library file" and "Load…" move a library between browsers or ports.

## Supabase (optional)

Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env`, then run these in the Supabase SQL editor, in order: `supabase/icons.sql`, `limits.sql`, `libraries.sql`, and `delete.sql` if the app may delete rows. Never use the service key in the app.

`scripts/one-off/move-supabase-icons.mjs` moves icons saved before libraries existed into a library of their own. It's a dry run unless you pass `--apply`, and backs everything up first. Delete it once you've used it.

## Claude helpers (optional)

Asking Claude to edit a selection, draw new versions, make icons from a list of names or tidy tags goes through a small local server, so your API key never reaches the browser.

```sh
cp server/.env.example server/.env   # add ANTHROPIC_API_KEY
npm run agent                        # http://127.0.0.1:5392, proxied at /api
```

Every answer is a list of JSON edit ops (`src/core/ops.ts`), applied with the editor's own geometry and checked before you see it. Nothing changes until you press Use it, Replace or Add, and each lands as one undo step.

## MCP server

The same ops and checks, for Claude Code or any MCP client, working on a library file:

```sh
npm run mcp:build
claude mcp add icon-legend -- node "$PWD/server/dist/mcp.mjs" --library "$PWD/my-icons.json"
```

Tools: `list_icons`, `get_icon`, `view_icon` (PNG), `create_icon`, `edit_icon`, `set_icon_info`, `check_icon`, `export_svgs`, `list_recipes`. Load the same file in the app with "Load…" to see the results.

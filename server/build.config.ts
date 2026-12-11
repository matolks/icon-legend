import { defineConfig } from 'vite'

/** Builds the agent server (npm run agent) and the MCP server (npm run mcp:build) for Node. */
export default defineConfig({
  build: {
    ssr: true,
    outDir: 'server/dist',
    emptyOutDir: true,
    target: 'node22',
    rollupOptions: {
      input: { main: 'server/main.ts', mcp: 'server/mcp/main.ts' },
      output: { entryFileNames: '[name].mjs', chunkFileNames: 'chunks/[name]-[hash].mjs' },
    },
  },
  publicDir: false,
  // Bundle paper too: its deep import has no file extension, which Node's ESM loader rejects.
  ssr: { noExternal: true },
})

import { defineConfig } from 'vite'

/** Builds the agent server into one Node file: npm run agent. */
export default defineConfig({
  build: {
    ssr: 'server/main.ts',
    outDir: 'server/dist',
    emptyOutDir: true,
    target: 'node22',
    rollupOptions: { output: { entryFileNames: 'main.mjs' } },
  },
  publicDir: false,
  // Bundle paper too: its deep import has no file extension, which Node's ESM loader rejects.
  ssr: { noExternal: true },
})

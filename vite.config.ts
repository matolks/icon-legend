import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { PORTS } from './ports.ts'

/**
 * Supabase's guides name these variables several ways. Accept the common ones, but pass only
 * the project URL and the public key to the browser. Nothing else in .env (a secret key,
 * say) is ever exposed, whatever it is called.
 */
const URL_NAMES = ['VITE_SUPABASE_URL', 'SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'PUBLIC_SUPABASE_URL']
const KEY_NAMES = [
  'VITE_SUPABASE_PUBLISHABLE_KEY',
  'VITE_SUPABASE_ANON_KEY',
  'VITE_SUPABASE_KEY',
  'SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_ANON_KEY',
  'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'PUBLIC_SUPABASE_ANON_KEY',
]

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const first = (names: string[]) => names.map((n) => env[n]?.trim()).find((v) => v) ?? ''
  return {
    plugins: [react()],
    // A fixed port, and an error instead of a quiet move to the next one if it's taken.
    // Saved work lives in the browser per address, so a moving port looks like a lost library.
    server: {
      port: PORTS.app,
      strictPort: true,
      // The agent server (npm run agent) holds the API key; the app only ever calls /api.
      proxy: { '/api': `http://127.0.0.1:${PORTS.agent}` },
    },
    preview: { port: PORTS.app, strictPort: true },
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(first(URL_NAMES)),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(first(KEY_NAMES)),
    },
  }
})

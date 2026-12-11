/**
 * Fixed local ports, in one place so the app, the agent server and the proxy can't drift
 * apart. Picked to stay clear of Vite's default 5173 and the usual 3000/8080.
 */
export const PORTS = {
  app: 5391,
  agent: 5392,
} as const

/**
 * The few Node APIs the agent server, MCP server, scripts and file tests use, typed by hand
 * so the repo needs no @types/node. Modules only: nothing here adds a global to the app.
 * Swap this for @types/node any time; the names match.
 */
declare module 'node:fs' {
  export function readFileSync(path: string, enc: 'utf8'): string
  export function readFileSync(path: string): Uint8Array
  export function writeFileSync(path: string, data: string | Uint8Array): void
  export function existsSync(path: string): boolean
  export function mkdirSync(path: string, opts?: { recursive?: boolean }): void
  export function renameSync(from: string, to: string): void
}

declare module 'node:path' {
  export function join(...parts: string[]): string
  export function dirname(p: string): string
  export function resolve(...parts: string[]): string
}

declare module 'node:zlib' {
  export function deflateSync(data: Uint8Array): Uint8Array
}

declare module 'node:process' {
  const process: {
    env: Record<string, string | undefined>
    argv: string[]
    cwd(): string
    exit(code?: number): never
    stdin: { on(ev: 'data', fn: (chunk: Uint8Array) => void): void; on(ev: 'end', fn: () => void): void; setEncoding(enc: 'utf8'): void }
    stdout: { write(s: string): boolean }
    stderr: { write(s: string): boolean }
  }
  export default process
}

declare module 'node:http' {
  export type IncomingMessage = {
    method?: string
    url?: string
    headers: Record<string, string | string[] | undefined>
    on(ev: 'data', fn: (chunk: Uint8Array) => void): void
    on(ev: 'end', fn: () => void): void
    on(ev: 'error', fn: (e: Error) => void): void
  }
  export type ServerResponse = {
    statusCode: number
    setHeader(name: string, value: string): void
    end(body?: string): void
  }
  export type Server = { listen(port: number, host: string, cb?: () => void): void; close(): void; address(): { port: number } | string | null }
  export function createServer(fn: (req: IncomingMessage, res: ServerResponse) => void): Server
}

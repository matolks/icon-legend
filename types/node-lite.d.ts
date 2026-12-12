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
  export function readdirSync(path: string): string[]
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
    execPath: string
    platform: string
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
  export type Server = { listen(port: number, host: string, cb?: () => void): void; close(): void; address(): { port: number } | string | null; on(ev: 'error', fn: (e: Error & { code?: string }) => void): void }
  export function createServer(fn: (req: IncomingMessage, res: ServerResponse) => void): Server
}

declare module 'node:child_process' {
  type Stream = { on(ev: 'data', fn: (chunk: string | Uint8Array) => void): void }
  export type ChildProcess = {
    stdin: { end(data?: string): void; on(ev: 'error', fn: (e: Error) => void): void }
    stdout: Stream
    stderr: Stream
    kill(signal?: string): boolean
    unref(): void
    on(ev: 'error', fn: (e: Error & { code?: string }) => void): void
    on(ev: 'close', fn: (code: number | null) => void): void
  }
  export function spawn(cmd: string, args: string[], opts?: { cwd?: string; env?: Record<string, string | undefined>; stdio?: string[] | string; shell?: boolean; detached?: boolean }): ChildProcess
}

declare module 'node:fs/promises' {
  export function mkdtemp(prefix: string): Promise<string>
  export function readFile(path: string, enc: 'utf8'): Promise<string>
  export function readFile(path: string): Promise<Uint8Array>
  export function writeFile(path: string, data: string | Uint8Array): Promise<void>
  export function rm(path: string, opts?: { recursive?: boolean; force?: boolean }): Promise<void>
}

declare module 'node:os' {
  export function tmpdir(): string
  export function homedir(): string
}

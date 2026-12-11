/** Names typed or pasted one per line (or separated by commas), cleaned, deduplicated, at most `max`. */
export function parseTitles(text: string, max = 200): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of text.split(/[\n,;]+/)) {
    const name = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim().slice(0, 80)
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    out.push(name)
    if (out.length >= max) break
  }
  return out
}

/**
 * Run `work` over `items`, at most `limit` at a time, in order of starting. Stops starting new
 * ones once the signal aborts; ones already running finish or fail on their own.
 */
export async function pool<T>(items: T[], limit: number, work: (item: T, index: number) => Promise<void>, signal?: AbortSignal): Promise<void> {
  let next = 0
  const lane = async () => {
    while (next < items.length && !signal?.aborted) {
      const i = next++
      await work(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, lane))
}

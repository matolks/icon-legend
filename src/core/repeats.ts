import { rasterize } from './render'
import { scaleShapes, shapesFor, type Icon, type Library, type Shape } from './model'

/**
 * Repeats and variations. A repeat is a new icon the library already has: the same name, a
 * near one ("trash" and "delete", "settings" and "gear", a typo), or a drawing that looks
 * almost the same. A variation is made on purpose (Bell off, Bell filled): it's linked to its
 * original with `variantOf`, grouped under it, and the repeat check leaves the group alone.
 */

/** Names that mean the same icon in most sets. A word can sit in more than one group. */
const SYNONYMS: string[][] = [
  ['trash', 'delete', 'bin', 'remove', 'garbage', 'trash can', 'rubbish'],
  ['settings', 'gear', 'cog', 'preferences', 'options', 'config'],
  ['search', 'magnifier', 'find', 'magnifying glass', 'lookup', 'loupe'],
  ['home', 'house'],
  ['user', 'person', 'profile', 'account', 'avatar'],
  ['users', 'people', 'group', 'team'],
  ['close', 'x', 'cancel', 'dismiss', 'cross'],
  ['add', 'plus', 'new', 'create'],
  ['minus', 'subtract'],
  ['edit', 'pencil', 'pen', 'compose', 'write'],
  ['mail', 'email', 'envelope', 'inbox'],
  ['chat', 'message', 'comment', 'speech bubble', 'conversation'],
  ['heart', 'like', 'love', 'favorite', 'favourite'],
  ['bell', 'notification', 'alarm'],
  ['warning', 'caution', 'alert', 'danger'],
  ['calendar', 'date', 'schedule', 'event'],
  ['clock', 'time', 'watch'],
  ['lock', 'locked', 'padlock', 'secure'],
  ['unlock', 'unlocked'],
  ['camera', 'photo camera'],
  ['image', 'picture', 'photo', 'gallery'],
  ['menu', 'hamburger'],
  ['more', 'ellipsis', 'dots', 'overflow', 'kebab', 'meatball'],
  ['info', 'information', 'about'],
  ['help', 'question', 'support', 'faq'],
  ['check', 'tick', 'done', 'checkmark', 'confirm', 'ok'],
  ['refresh', 'reload', 'sync', 'retry'],
  ['cart', 'shopping cart', 'basket', 'trolley'],
  ['bag', 'shopping bag'],
  ['wallet', 'purse'],
  ['money', 'cash', 'dollar', 'banknote'],
  ['card', 'credit card', 'payment', 'debit card'],
  ['document', 'file', 'page', 'doc'],
  ['folder', 'directory'],
  ['link', 'chain', 'url', 'hyperlink'],
  ['location', 'pin', 'map pin', 'place', 'marker'],
  ['phone', 'call', 'telephone'],
  ['logout', 'log out', 'sign out', 'exit'],
  ['login', 'log in', 'sign in'],
  ['filter', 'funnel'],
  ['eye', 'view', 'show', 'visible', 'preview'],
  ['eye off', 'hide', 'hidden', 'invisible'],
  ['globe', 'world', 'earth', 'language', 'web'],
  ['moon', 'dark mode', 'night'],
  ['sun', 'light mode', 'day', 'brightness'],
  ['bolt', 'lightning', 'flash', 'zap'],
  ['power', 'on off', 'shutdown'],
  ['download', 'save to device'],
  ['upload'],
  ['share', 'send to'],
  ['send', 'paper plane'],
  ['bookmark', 'save'],
  ['star', 'rating', 'rate'],
  ['tag', 'label'],
  ['play', 'start'],
  ['volume', 'sound', 'speaker', 'audio'],
  ['mute', 'volume off', 'sound off'],
  ['microphone', 'mic'],
  ['copy', 'duplicate'],
  ['chart', 'graph', 'analytics', 'stats', 'statistics'],
  ['grid', 'apps', 'dashboard'],
  ['list', 'bullet list'],
  ['gift', 'present'],
  ['key', 'password'],
  ['shield', 'security', 'protection'],
  ['cloud'],
  ['arrow left', 'back', 'previous', 'left'],
  ['arrow right', 'forward', 'next', 'right'],
  ['arrow up', 'up'],
  ['arrow down', 'down'],
  ['expand', 'maximize', 'fullscreen'],
  ['collapse', 'minimize'],
]

const FILLER = new Set(['icon', 'the', 'a', 'an', 'glyph', 'symbol'])

/** "Trash Cans icon" → "trash can": lowercase, plain words, singular, no filler. */
export function normName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w && !FILLER.has(w))
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') ? w.slice(0, -1) : w))
    .join(' ')
}

const GROUP = new Map<string, number[]>()
SYNONYMS.forEach((g, n) => {
  for (const w of g) {
    const k = normName(w)
    GROUP.set(k, [...(GROUP.get(k) ?? []), n])
  }
})

function edits(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) return 2
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}

export type Repeat = { kind: 'same' | 'near' | 'look'; icon: Icon; why: string }

/** How two names relate: the same icon by name, a near one, or neither. */
export function nameMatch(a: string, b: string): 'same' | 'near' | null {
  const x = normName(a)
  const y = normName(b)
  if (!x || !y) return null
  if (x === y) return 'same'
  const gx = GROUP.get(x)
  if (gx && GROUP.get(y)?.some((g) => gx.includes(g))) return 'near'
  if ([...x.split(' ')].sort().join(' ') === [...y.split(' ')].sort().join(' ')) return 'near'
  if (x.length >= 5 && y.length >= 5 && !/\d/.test(x + y) && edits(x, y) === 1) return 'near'
  return null
}

/** The original an icon belongs to: itself, or the icon it's a variation of. */
export const rootId = (icon: Icon, lib: Library): string => (icon.variantOf && lib.icons.some((i) => i.id === icon.variantOf) ? icon.variantOf : icon.id)

/**
 * Whether the library already has an icon by this name, or a near one. `variantOf` exempts
 * that icon's own group, so "Bell off" made from Bell isn't flagged against Bell. An exact
 * name is flagged even in the group: two "Bell off" icons are still a repeat.
 */
export function findRepeat(name: string, lib: Library, opts: { variantOf?: string; skip?: string } = {}): Repeat | null {
  const group = opts.variantOf ? rootIdOf(opts.variantOf, lib) : null
  let near: Repeat | null = null
  for (const icon of lib.icons) {
    if (icon.id === opts.skip || !icon.name?.trim()) continue
    const m = nameMatch(name, icon.name)
    if (m === 'same') return { kind: 'same', icon, why: `${icon.name} is already here` }
    if (m === 'near' && !near && !(group && rootId(icon, lib) === group)) near = { kind: 'near', icon, why: `${icon.name} is already here, and usually means the same` }
  }
  return near
}

const rootIdOf = (id: string, lib: Library) => {
  const icon = lib.icons.find((i) => i.id === id)
  return icon ? rootId(icon, lib) : id
}

/** Repeats in the library for a list of names. */
export function checkNames(names: string[], lib: Library): Map<string, Repeat> {
  const out = new Map<string, Repeat>()
  for (const n of names) {
    const r = findRepeat(n, lib)
    if (r) out.set(n, r)
  }
  return out
}

const GRID = 16
const masks = new WeakMap<Icon, Uint8Array | null>()

/** A 16 × 16 mask of where the ink is, the drawing scaled to fill the same canvas. */
function maskOf(shapes: Shape[], size: number, strokeWidth: number): Uint8Array | null {
  if (!shapes.length) return null
  const scaled = size === GRID ? shapes : scaleShapes(shapes, GRID / size)
  const { ink } = rasterize(scaled, GRID, (strokeWidth * GRID) / size, 1, 2)
  const out = new Uint8Array(ink.length)
  for (let n = 0; n < ink.length; n++) out[n] = ink[n] > 96 ? 1 : 0
  return out
}

function iconMask(icon: Icon): Uint8Array | null {
  if (!masks.has(icon)) masks.set(icon, maskOf(shapesFor(icon, icon.source), icon.source, icon.variants[icon.source]?.strokeWidth ?? 1.5))
  return masks.get(icon)!
}

/** How much two masks overlap: shared ink over all ink, 0 to 1. */
function overlap(a: Uint8Array, b: Uint8Array): number {
  let both = 0
  let either = 0
  for (let n = 0; n < a.length; n++) {
    both += a[n] & b[n]
    either += a[n] | b[n]
  }
  return either ? both / either : 0
}

/** Drawings this close are the same icon at a glance. */
export const LOOK_ALIKE = 0.82

/**
 * The library icon a drawing looks almost the same as, if any. Its own group is skipped
 * (a variation is meant to look like its original), and so is `skip`.
 */
export function lookAlike(shapes: Shape[], size: number, strokeWidth: number, lib: Library, opts: { variantOf?: string; skip?: string } = {}): Repeat | null {
  const mine = maskOf(shapes, size, strokeWidth)
  if (!mine) return null
  const group = opts.variantOf ? rootIdOf(opts.variantOf, lib) : null
  let best: { icon: Icon; score: number } | null = null
  for (const icon of lib.icons) {
    if (icon.id === opts.skip || (group && rootId(icon, lib) === group)) continue
    const m = iconMask(icon)
    if (!m) continue
    const score = overlap(mine, m)
    if (score >= LOOK_ALIKE && (!best || score > best.score)) best = { icon, score }
  }
  return best ? { kind: 'look', icon: best.icon, why: `Looks almost the same as ${best.icon.name || 'an icon here'}` } : null
}

/** Icons in their groups: each original, then its variations, in the order given. */
export function grouped(icons: Icon[], lib: Library): Icon[] {
  const kids = new Map<string, Icon[]>()
  const tops: Icon[] = []
  for (const i of icons) {
    const root = rootId(i, lib)
    if (root !== i.id && icons.some((x) => x.id === root)) kids.set(root, [...(kids.get(root) ?? []), i])
    else tops.push(i)
  }
  return tops.flatMap((i) => [i, ...(kids.get(i.id) ?? [])])
}

/** Common variations, as the word that follows the original's name. */
export const VARIATIONS = ['off', 'filled', 'outline', 'plus', 'minus', 'check', 'alert', 'dot']

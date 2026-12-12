import { svgFor } from './core/export'
import type { Icon, LibraryStyle, Shape } from './core/model'
import type { Incoming } from './core/transfer'

/**
 * The app's own clipboard. It lives outside any one library's editor, so a copy survives
 * switching library, and in sessionStorage, so it survives a reload. A copy also goes to the
 * system clipboard as SVG, for pasting into other apps.
 */
export type ShapeClip = { kind: 'shapes'; shapes: Shape[]; size: number; strokeWidth: number; iconId: string; libraryId: string; style?: LibraryStyle; pastes: number }
export type IconClip = { kind: 'icons' } & Incoming
export type Clip = ShapeClip | IconClip

const KEY = 'icon-legend.clipboard'
let current: Clip | null = null

export function readClip(store: Pick<Storage, 'getItem'> | undefined = globalThis.sessionStorage): Clip | null {
  if (current) return current
  try {
    const raw = store?.getItem(KEY)
    current = raw ? (JSON.parse(raw) as Clip) : null
  } catch {
    current = null
  }
  return current
}

export function writeClip(clip: Clip, store: Pick<Storage, 'setItem'> | undefined = globalThis.sessionStorage) {
  current = clip
  try {
    store?.setItem(KEY, JSON.stringify(clip))
  } catch {
    /* too big or blocked: it still works until a reload */
  }
}

/** Forget the clipboard, for tests. */
export const clearClip = () => {
  current = null
}

/** The clip as SVG: the shapes on their own canvas, or each icon at its main size. */
export function clipSvg(clip: Clip): string {
  if (clip.kind === 'shapes') {
    const icon: Icon = { id: 'clip', name: 'Copied shapes', source: clip.size, variants: { [clip.size]: { strokeWidth: clip.strokeWidth, shapes: clip.shapes } } }
    return svgFor(icon, clip.size, clip.style)
  }
  return clip.icons.map((i) => svgFor(i, i.source, clip.from.style)).join('\n')
}

/** Put the clip on the system clipboard too, quietly: the app's own copy works either way. */
export function toSystem(clip: Clip) {
  try {
    void navigator.clipboard?.writeText(clipSvg(clip)).catch(() => {})
  } catch {
    /* no clipboard here */
  }
}

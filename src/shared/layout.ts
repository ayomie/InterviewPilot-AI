/** Pure layout maths for the focus modes and floating coaching panel. Unit-tested. */

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Coaching panel rectangle as fractions (0..1) of its container. */
export const DEFAULT_COACH_RECT: Rect = { x: 0.24, y: 0.02, w: 0.48, h: 0.8 }
export const DEFAULT_MOCK_COACH_RECT: Rect = { x: 0.6, y: 0, w: 0.4, h: 0.96 }
export const COACH_MIN = { w: 320, h: 240 }

export const OPACITY_LIMITS = {
  window: { min: 0.4, max: 1 },
  /** Panels keep some backing so text stays readable over video. */
  panel: { min: 0.2, max: 1 }
} as const

export const FONT_LIMITS = { min: 12, max: 28 } as const

export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n))
}

/**
 * Fractional rect -> pixel rect inside a container, kept fully visible and at least
 * the minimum size (or the container size if that is smaller).
 */
export function toPixels(r: Rect, cw: number, ch: number, min = COACH_MIN): Rect {
  const w = clamp(r.w * cw, Math.min(min.w, cw), cw)
  const h = clamp(r.h * ch, Math.min(min.h, ch), ch)
  const x = clamp(r.x * cw, 0, Math.max(0, cw - w))
  const y = clamp(r.y * ch, 0, Math.max(0, ch - h))
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }
}

/** Pixel rect -> fractions of the container, rounded to keep stored values small. */
export function toFractions(r: Rect, cw: number, ch: number): Rect {
  const f = (n: number) => Math.round(clamp(n, 0, 1) * 10000) / 10000
  return { x: f(r.x / cw), y: f(r.y / ch), w: f(r.w / cw), h: f(r.h / ch) }
}

/**
 * Keep a window on a connected display. If less than `minVisible` pixels of it would be
 * visible on any display (for example a monitor was unplugged), move it onto the
 * nearest display's work area and shrink it to fit.
 */
export function fitToDisplays(b: Rect, workAreas: Rect[], minVisible = 80): Rect {
  if (workAreas.length === 0) return b
  const overlap = (a: Rect) => Math.max(0, Math.min(b.x + b.w, a.x + a.w) - Math.max(b.x, a.x)) * Math.max(0, Math.min(b.y + b.h, a.y + a.h) - Math.max(b.y, a.y))
  const best = workAreas.reduce((p, a) => (overlap(a) > overlap(p) ? a : p), workAreas[0]!)
  if (overlap(best) >= minVisible * minVisible) return b
  const cx = b.x + b.w / 2
  const cy = b.y + b.h / 2
  const dist = (a: Rect) => Math.hypot(clamp(cx, a.x, a.x + a.w) - cx, clamp(cy, a.y, a.y + a.h) - cy)
  const target = workAreas.reduce((p, a) => (dist(a) < dist(p) ? a : p), workAreas[0]!)
  const w = Math.min(b.w, target.w)
  const h = Math.min(b.h, target.h)
  return { x: clamp(b.x, target.x, target.x + target.w - w), y: clamp(b.y, target.y, target.y + target.h - h), w, h }
}

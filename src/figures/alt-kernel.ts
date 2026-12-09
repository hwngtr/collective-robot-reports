/* Paint kit for the alternative renderings.
 *
 * The originals speak the editorial language of the site: paper, hairlines,
 * one accent. The alternatives deliberately do not. Each one is a small
 * bright toy-box scene built from a different metaphor — a play-mat
 * racetrack, candy hills, a toy station platform — while running the exact
 * same simulation underneath. This module only shares the primitives those
 * scenes need: pastel gradients, deterministic confetti grain, chunky
 * ink-outlined strokes, proportional text. Nothing here knows what any
 * figure means. */

import type { FigureCanvas } from './types'

export type Pt = readonly [number, number]

export type AltBox = Readonly<{ x: number; y: number; w: number; h: number }>

/* Deterministic LCG so grain and starfields are stable between redraws. */
export const altRng = (seed: number): (() => number) => {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

export const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

/* Vertical gradient ground with a deterministic speckle field (stars,
   embers, grass flecks, bubbles — the same code, different seed/count). */
export const altBackground = (
  g: FigureCanvas,
  top: string,
  bottom: string,
  opts?: Readonly<{ seed?: number; speckles?: number; speckleColor?: string; maxR?: number }>,
): void => {
  const c = g.ctx
  const grad = c.createLinearGradient(0, 0, 0, g.h)
  grad.addColorStop(0, top)
  grad.addColorStop(1, bottom)
  c.fillStyle = grad
  c.fillRect(0, 0, g.w, g.h)
  const count = opts?.speckles ?? 90
  if (count > 0) {
    const rand = altRng(opts?.seed ?? 7)
    c.save()
    c.fillStyle = opts?.speckleColor ?? '#ffffff'
    for (let i = 0; i < count; i++) {
      const x = rand() * g.w
      const y = rand() * g.h
      const r = 0.6 + rand() * (opts?.maxR ?? 1.4)
      c.globalAlpha = 0.08 + rand() * 0.4
      c.beginPath()
      c.arc(x, y, r, 0, Math.PI * 2)
      c.fill()
    }
    c.restore()
  }
}

/* Simple proportional projector: world domain -> box, y up. */
export const makeProject = (
  box: AltBox,
  x: readonly [number, number],
  y: readonly [number, number],
): Readonly<{
  x: (v: number) => number
  y: (v: number) => number
  k: number
  box: AltBox
}> => {
  const kx = box.w / (x[1] - x[0])
  const ky = box.h / (y[1] - y[0])
  return {
    x: (v) => box.x + (v - x[0]) * kx,
    y: (v) => box.y + box.h - (v - y[0]) * ky,
    k: Math.min(kx, ky),
    box,
  }
}

/* A stroked polyline with a soft halo. Points are CSS pixels. */
export const glowPath = (
  g: FigureCanvas,
  pts: ReadonlyArray<Pt>,
  color: string,
  width: number,
  opts?: Readonly<{ glow?: number; alpha?: number; dash?: ReadonlyArray<number> }>,
): void => {
  if (pts.length < 2) return
  const c = g.ctx
  c.save()
  c.globalAlpha = opts?.alpha ?? 1
  c.strokeStyle = color
  c.lineWidth = width
  c.lineJoin = 'round'
  c.lineCap = 'round'
  c.setLineDash(opts?.dash ? [...opts.dash] : [])
  c.shadowColor = color
  c.shadowBlur = opts?.glow ?? 12
  c.beginPath()
  pts.forEach((p, i) => {
    if (i === 0) c.moveTo(p[0], p[1])
    else c.lineTo(p[0], p[1])
  })
  c.stroke()
  c.restore()
}

export const glowDot = (
  g: FigureCanvas,
  x: number,
  y: number,
  r: number,
  color: string,
  opts?: Readonly<{ glow?: number; alpha?: number; fill?: string }>,
): void => {
  const c = g.ctx
  c.save()
  c.globalAlpha = opts?.alpha ?? 1
  c.shadowColor = color
  c.shadowBlur = opts?.glow ?? 14
  c.fillStyle = opts?.fill ?? color
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fill()
  c.restore()
}

/* One text voice for the scenes. Sizes stay at or above the 12px floor the
   kernel enforces everywhere else; the scenes are loud, not tiny. */
export const sceneText = (
  g: FigureCanvas,
  text: string,
  x: number,
  y: number,
  opts: Readonly<{
    size?: number
    color?: string
    weight?: number
    align?: CanvasTextAlign
    font?: 'serif' | 'mono' | 'sans'
    alpha?: number
  }> = {},
): void => {
  const c = g.ctx
  const family =
    opts.font === 'mono'
      ? "'IBM Plex Mono', ui-monospace, monospace"
      : opts.font === 'sans'
        ? "Inter, -apple-system, sans-serif"
        : "'Iowan Old Style', 'Palatino Linotype', Georgia, serif"
  c.save()
  c.globalAlpha = opts.alpha ?? 1
  c.font = `${opts.weight ?? 400} ${opts.size ?? 14}px ${family}`
  c.textAlign = opts.align ?? 'left'
  c.textBaseline = 'alphabetic'
  c.fillStyle = opts.color ?? '#1e293b'
  c.fillText(text, x, y)
  c.restore()
}

/* The scene heading every alternative shares: a mono eyebrow naming the
   physics, a large serif title naming the metaphor. */
export const titleBlock = (
  g: FigureCanvas,
  eyebrow: string,
  title: string,
  opts?: Readonly<{ color?: string; accent?: string }>,
): void => {
  sceneText(g, eyebrow.toUpperCase(), 22, 30, {
    size: 12,
    weight: 700,
    font: 'mono',
    color: opts?.accent ?? '#0369a1',
  })
  sceneText(g, title, 22, 64, {
    size: 28,
    weight: 700,
    color: opts?.color ?? '#1e293b',
  })
}

/* The toy-box palette: saturated candy inks on pastel grounds, every shape
   carrying a 2.5px ink outline so colour is never the only channel. */
export const TOY = {
  ink: '#1e293b',
  coral: '#f43f5e',
  orange: '#f59e0b',
  amber: '#fbbf24',
  sky: '#0ea5e9',
  teal: '#14b8a6',
  green: '#22c55e',
  violet: '#8b5cf6',
  pink: '#ec4899',
  paper: '#fff7ed',
} as const

export const CANDY: ReadonlyArray<string> = [
  TOY.coral,
  TOY.orange,
  TOY.sky,
  TOY.teal,
  TOY.violet,
  TOY.pink,
  TOY.green,
]

/* Rounded-rect path (manual: roundRect is not in every TS dom lib). */
export const rr = (
  g: Pick<FigureCanvas, 'ctx'>,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void => {
  const c = g.ctx
  const rad = Math.min(r, w / 2, h / 2)
  c.beginPath()
  c.moveTo(x + rad, y)
  c.lineTo(x + w - rad, y)
  c.arcTo(x + w, y, x + w, y + rad, rad)
  c.lineTo(x + w, y + h - rad)
  c.arcTo(x + w, y + h, x + w - rad, y + h, rad)
  c.lineTo(x + rad, y + h)
  c.arcTo(x, y + h, x, y + h - rad, rad)
  c.lineTo(x, y + rad)
  c.arcTo(x, y, x + rad, y, rad)
  c.closePath()
}

/* A chunky toy panel: pastel fill, ink outline, no shadow. */
export const toyPanel = (
  g: FigureCanvas,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  radius = 12,
): void => {
  const c = g.ctx
  rr(g, x, y, w, h, radius)
  c.fillStyle = fill
  c.fill()
  c.strokeStyle = TOY.ink
  c.lineWidth = 2.5
  c.stroke()
}

/* A chunky outlined disc — the toy-box equivalent of a halo dot. */
export const toyDot = (
  g: FigureCanvas,
  x: number,
  y: number,
  r: number,
  fill: string,
  opts?: Readonly<{ alpha?: number; ring?: string }>,
): void => {
  const c = g.ctx
  c.save()
  c.globalAlpha = opts?.alpha ?? 1
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fillStyle = fill
  c.fill()
  c.strokeStyle = opts?.ring ?? TOY.ink
  c.lineWidth = Math.max(1.5, r * 0.18)
  c.stroke()
  c.restore()
}

/* Chunky stroke with a white halo underneath, so a candy line stays legible
   crossing other candy lines. Points are CSS pixels. */
export const chunkPath = (
  g: FigureCanvas,
  pts: ReadonlyArray<Pt>,
  color: string,
  width: number,
  opts?: Readonly<{ alpha?: number; dash?: ReadonlyArray<number>; halo?: boolean }>,
): void => {
  if (pts.length < 2) return
  const c = g.ctx
  const stroke = (w: number, style: string, alpha: number): void => {
    c.save()
    c.globalAlpha = alpha
    c.strokeStyle = style
    c.lineWidth = w
    c.lineJoin = 'round'
    c.lineCap = 'round'
    c.setLineDash(opts?.dash ? [...opts.dash] : [])
    c.beginPath()
    pts.forEach((p, i) => {
      if (i === 0) c.moveTo(p[0], p[1])
      else c.lineTo(p[0], p[1])
    })
    c.stroke()
    c.restore()
  }
  if (opts?.halo ?? true) stroke(width + 4.5, '#ffffff', 0.85 * (opts?.alpha ?? 1))
  stroke(width, color, opts?.alpha ?? 1)
}

/* Colour ramp helper: dark -> mid -> hot, for heat fields and J tiles. */
const hexRgb = (hex: string): readonly [number, number, number] => {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export const ramp = (stops: ReadonlyArray<string>, t: number): string => {
  const u = clamp01(t)
  const seg = Math.min(stops.length - 2, Math.floor(u * (stops.length - 1)))
  const f = u * (stops.length - 1) - seg
  const a = hexRgb(stops[seg] ?? '#000000')
  const b = hexRgb(stops[seg + 1] ?? '#ffffff')
  const mix = (i: number): number => Math.round(lerp(a[i] ?? 0, b[i] ?? 255, f))
  return `rgb(${mix(0)}, ${mix(1)}, ${mix(2)})`
}

export const INFERNO: ReadonlyArray<string> = ['#160b2e', '#57106e', '#bc3754', '#f98e09', '#fcffa4']
export const OCEAN: ReadonlyArray<string> = ['#06121f', '#0b3d5c', '#0e7490', '#22d3ee', '#a5f3fc']
/* Daylight heat ramp for toy tiles: cream -> peach -> coral -> violet. */
export const TOYHEAT: ReadonlyArray<string> = ['#fef3c7', '#fcd9a8', '#fda4af', '#fb7185', '#e11d48']

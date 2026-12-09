/* Figures for Article 3: urn dynamics (phase diagram and trajectories) and
   the Buffon-needle nest estimate.

   The plate is wide and short. The kernel's Plot.axes keeps one uniform scale
   so spatial drawings stay honest, which is right for the nest but collapses a
   chart: 200 draws against s in [0,1] would be a 4px band. Chart axes below
   therefore use independent x and y scales, drawn with the same hairline
   frame, 12px ticks and 12px titles as the kernel.

   Every figure is a storyboard. `frames` on the spec carries the argument as
   DOM captions, and draw receives the frame's `t` in [0,1]. A frame is a
   still, so each draw is a pure function of the controls and `t`: the
   stochastic models always run the same fixed-seed, fixed-length simulation
   and only the visible window moves. */

import {
  altBackground,
  CANDY,
  chunkPath,
  makeProject,
  rr,
  sceneText,
  titleBlock,
  toyDot,
  toyPanel,
  TOY,
} from './alt-kernel'
import { Plot, type Box, type Frame, type PlaceEntry, type Projection } from './kernel'
import type { FigureCanvas, FigureControl, FigureParams, FigureSpec, FrameState } from './types'

type Point = Readonly<{ x: number; y: number }>
type LabelBox = Readonly<{ left: number; top: number; width: number; height: number }>

/* The editorial note grey of the type system. */
const NOTE = '#787168'

/* The Φ slider's default. The phase storyboard sweeps Φ while the slider sits
   here; once the reader moves it, their value wins over the story. */
const PHI_DEFAULT = 0.75

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))

/* The story position of a frame, guarded to [0, 1]. */
const frameT = (frame: FrameState): number => clamp01(frame.t)

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

const overlaps = (a: LabelBox, b: LabelBox, gap = 0): boolean =>
  a.left < b.left + b.width + gap &&
  b.left < a.left + a.width + gap &&
  a.top < b.top + b.height + gap &&
  b.top < a.top + a.height + gap

const numberParam = (params: FigureParams, key: string, fallback: number): number => {
  const value = params[key]
  return typeof value === 'number' ? value : fallback
}

const stringParam = (params: FigureParams, key: string, fallback: string): string => {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
}

/* The source's linear congruential generator, kept bit for bit so the urn
   trajectories and scout walks match the static report. */
const rng = (seed: number): (() => number) => {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return (s + 0.5) / 4294967296
  }
}

/* Positive-feedback probability of the three urn models. */
const pfb = (s: number, mode: string, phi: number): number => {
  if (mode === 'ehrenfest') return 0
  if (mode === 'eigen') return 1
  return phi * Math.sin(Math.PI * s)
}

const drift = (s: number, mode: string, phi: number): number =>
  4 * (pfb(s, mode, phi) - 0.5) * (s - 0.5)

const entropy = (s: number): number =>
  s <= 1e-6 || s >= 1 - 1e-6 ? 0 : -s * Math.log2(s) - (1 - s) * Math.log2(1 - s)

/* Outer stable equilibria of the Swarm Urn, q and 1 - q. */
const stableFraction = (phi: number): number =>
  Math.asin(Math.min(1, 1 / (2 * phi))) / Math.PI

/* ---- Shared drawing ---------------------------------------------------- */

const measure = (
  c: CanvasRenderingContext2D,
  text: string,
  size: number,
  weight = 500,
  font = Plot.FONT,
): number => {
  c.save()
  c.font = `${weight} ${Math.max(Plot.SIZE.min, size)}px ${font}`
  const width = c.measureText(text).width
  c.restore()
  return width
}

/* The box a text call occupies, in the same terms the label solver uses. */
const textBox = (
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  o: Readonly<{
    size?: number
    weight?: number
    font?: string
    align?: CanvasTextAlign
    baseline?: CanvasTextBaseline
  }> = {},
): LabelBox => {
  const size = Math.max(Plot.SIZE.min, o.size ?? Plot.SIZE.tick)
  const width = measure(c, text, size, o.weight ?? 500, o.font ?? Plot.FONT)
  const align = o.align ?? 'left'
  const baseline = o.baseline ?? 'middle'
  const left = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x
  const top =
    baseline === 'middle'
      ? y - size / 2
      : baseline === 'top'
        ? y
        : baseline === 'bottom'
          ? y - size
          : y - size * 0.8
  return { left, top, width, height: size * 1.25 }
}

const strokePath = (
  c: CanvasRenderingContext2D,
  points: ReadonlyArray<readonly [number, number]>,
  color: string,
  width: number,
  dash?: ReadonlyArray<number>,
): void => {
  c.save()
  c.strokeStyle = color
  c.lineWidth = width
  c.setLineDash(dash ? [...dash] : [])
  c.beginPath()
  points.forEach(([x, y], index) => {
    if (index) c.lineTo(x, y)
    else c.moveTo(x, y)
  })
  c.stroke()
  c.restore()
}

/* A chart projection: independent scales for x and y, frame on the box. */
const plane = (
  box: Box,
  x: readonly [number, number],
  y: readonly [number, number],
): Projection => {
  const [x0, x1] = x
  const [y0, y1] = y
  const sx = box.w / (x1 - x0 || 1)
  const sy = box.h / (y1 - y0 || 1)
  return {
    x: (value) => box.x + (value - x0) * sx,
    y: (value) => box.y + box.h - (value - y0) * sy,
    invX: (px) => x0 + (px - box.x) / sx,
    invY: (py) => y0 + (box.y + box.h - py) / sy,
    k: Math.min(sx, sy),
    box,
    frame: { left: box.x, right: box.x + box.w, top: box.y, bottom: box.y + box.h },
  }
}

/* A spatial projection: the kernel's single honest scale, framed on the data. */
const uniform = (
  g: FigureCanvas,
  box: Box,
  x: readonly [number, number],
  y: readonly [number, number],
): Projection => {
  const base = Plot.fit(g, { box, x, y })
  const left = Math.min(base.x(x[0]), base.x(x[1]))
  const right = Math.max(base.x(x[0]), base.x(x[1]))
  const top = Math.min(base.y(y[0]), base.y(y[1]))
  const bottom = Math.max(base.y(y[0]), base.y(y[1]))
  return { ...base, frame: { left, right, top, bottom } }
}

const fmtTick = (value: number): string => {
  if (Math.abs(value) < 1e-9) return '0'
  if (Number.isInteger(value)) return value.toFixed(0)
  if (Math.abs(value) >= 1) return value.toFixed(1)
  return value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
}

const verticalText = (
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: Readonly<{ size?: number; color?: string; font?: string; weight?: number }> = {},
): void => {
  c.save()
  c.translate(x, y)
  c.rotate(-Math.PI / 2)
  Plot.text(c, text, 0, 0, { ...options, align: 'center', baseline: 'middle' })
  c.restore()
}

type AxisOptions = Readonly<{
  xTicks: ReadonlyArray<number>
  yTicks: ReadonlyArray<number>
  xLabel?: string
  yLabel?: string
  xLabelY?: number
}>

/* Chrome only: hairline frame and ticks in the structural rule colour, tick
   values in mono, axis titles as serif notes. No gridlines. Returns every text
   box it drew so callers can feed them to the label solver. */
const drawAxes = (g: FigureCanvas, p: Projection, o: AxisOptions): Array<LabelBox> => {
  const c = g.ctx
  const C = Plot.COLOR
  const L = Plot.LINE
  const F = p.frame
  const boxes: Array<LabelBox> = []
  c.save()
  c.strokeStyle = C.rule
  c.lineWidth = L.hair
  c.beginPath()
  c.moveTo(F.left, Math.round(F.bottom) + 0.5)
  c.lineTo(F.right, Math.round(F.bottom) + 0.5)
  c.moveTo(Math.round(F.left) - 0.5, F.top)
  c.lineTo(Math.round(F.left) - 0.5, F.bottom)
  c.stroke()
  o.xTicks.forEach((value) => {
    const px = Math.round(p.x(value)) + 0.5
    c.beginPath()
    c.moveTo(px, F.bottom)
    c.lineTo(px, F.bottom + 4)
    c.stroke()
  })
  o.yTicks.forEach((value) => {
    const py = Math.round(p.y(value)) + 0.5
    c.beginPath()
    c.moveTo(F.left - 4, py)
    c.lineTo(F.left, py)
    c.stroke()
  })
  c.restore()
  o.xTicks.forEach((value) => {
    Plot.text(c, fmtTick(value), p.x(value), F.bottom + 9, {
      size: Plot.SIZE.tick,
      color: C.tick,
      align: 'center',
      baseline: 'top',
      font: Plot.MONO,
      weight: 400,
    })
    boxes.push(
      textBox(c, fmtTick(value), p.x(value), F.bottom + 9, {
        size: Plot.SIZE.tick,
        align: 'center',
        baseline: 'top',
        font: Plot.MONO,
        weight: 400,
      }),
    )
  })
  o.yTicks.forEach((value) => {
    Plot.text(c, fmtTick(value), F.left - 7, p.y(value), {
      size: Plot.SIZE.tick,
      color: C.tick,
      align: 'right',
      font: Plot.MONO,
      weight: 400,
    })
    boxes.push(
      textBox(c, fmtTick(value), F.left - 7, p.y(value), {
        size: Plot.SIZE.tick,
        align: 'right',
        font: Plot.MONO,
        weight: 400,
      }),
    )
  })
  if (o.xLabel) {
    const y = o.xLabelY ?? g.h - 2
    Plot.text(c, o.xLabel, F.right, y, {
      size: Plot.SIZE.tick,
      color: NOTE,
      align: 'right',
      baseline: 'bottom',
      font: Plot.SERIF,
      weight: 300,
    })
    boxes.push(
      textBox(c, o.xLabel, F.right, y, {
        size: Plot.SIZE.tick,
        align: 'right',
        baseline: 'bottom',
        font: Plot.SERIF,
        weight: 300,
      }),
    )
  }
  if (o.yLabel) {
    const y = (F.top + F.bottom) / 2
    verticalText(c, o.yLabel, 8, y, {
      size: Plot.SIZE.tick,
      color: NOTE,
      font: Plot.SERIF,
      weight: 300,
    })
    /* Rotated a quarter turn: 12px tall, as wide as the text is long. */
    const long = measure(c, o.yLabel, Plot.SIZE.tick, 300, Plot.SERIF)
    boxes.push({ left: 2, top: y - long / 2, width: Plot.SIZE.tick, height: long })
  }
  return boxes
}

/* The claim lives in its own top band: never over the data. It is a short
   annotation, so it takes the serif label face at the 12px floor, in ink.
   Returns the boxes it drew for the label solver. */
const drawClaim = (
  g: FigureCanvas,
  text: string,
  reserveRight = 0,
): Array<LabelBox> => {
  const c = g.ctx
  const size = Plot.SIZE.tick
  const max = g.w - 30 - reserveRight
  const lines: Array<string> = []
  let line = ''
  text.split(' ').forEach((word) => {
    const next = line ? `${line} ${word}` : word
    if (line && measure(c, next, size, 600, Plot.SERIF) > max) {
      lines.push(line)
      line = word
    } else {
      line = next
    }
  })
  if (line) lines.push(line)
  const shown = lines.slice(0, 2)
  if (lines.length > 2 && shown.length > 1) {
    const last = shown[1]
    if (last) shown[1] = `${last} …`
  }
  c.save()
  c.fillStyle = Plot.COLOR.ink
  c.beginPath()
  c.arc(9, 15, 3, 0, Math.PI * 2)
  c.fill()
  c.restore()
  const boxes: Array<LabelBox> = []
  shown.forEach((str, index) => {
    Plot.text(c, str, 16, 15 + index * (size + 4), {
      size,
      weight: 600,
      color: Plot.COLOR.ink,
      font: Plot.SERIF,
    })
    boxes.push({
      left: 16,
      top: 15 + index * (size + 4) - size / 2,
      width: measure(c, str, size, 600, Plot.SERIF),
      height: size * 1.25,
    })
  })
  return boxes
}

const marker = (
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  filled: boolean,
): void => {
  c.save()
  c.beginPath()
  c.arc(x, y, 4, 0, Math.PI * 2)
  if (filled) {
    c.fillStyle = color
    c.fill()
  } else {
    c.fillStyle = Plot.COLOR.paper
    c.fill()
    c.strokeStyle = color
    c.lineWidth = 1.5
    c.stroke()
  }
  c.restore()
}

/* A flow arrow on the phase line. */
const arrow = (
  c: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  y: number,
  color: string,
): void => {
  const span = Math.abs(x1 - x0)
  if (span < 10) return
  const dir = x1 >= x0 ? 1 : -1
  const head = 5
  c.save()
  c.strokeStyle = color
  c.fillStyle = color
  c.lineWidth = 1.25
  c.beginPath()
  c.moveTo(x0, y)
  c.lineTo(x1, y)
  c.stroke()
  c.beginPath()
  c.moveTo(x1, y)
  c.lineTo(x1 - dir * head, y - head * 0.65)
  c.lineTo(x1 - dir * head, y + head * 0.65)
  c.closePath()
  c.fill()
  c.restore()
}

/* ---- Phase diagram ----------------------------------------------------- */

const drawPhase = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const C = Plot.COLOR
  const L = Plot.LINE
  const c = g.ctx
  const mode = stringParam(params, 'urn-mode', 'swarm')
  const slider = numberParam(params, 'urn-phi', PHI_DEFAULT)
  /* The storyboard sweeps Φ from the monostable regime through the pitchfork
     into bistability. Moving the Φ slider takes over from the story: the
     reader's value then wins on every frame. */
  const phi = Math.abs(slider - PHI_DEFAULT) < 1e-9 ? lerp(0.28, 0.8, frameT(frame)) : slider
  const compact = Plot.compact(g)
  const p = plane({ x: 52, y: 40, w: g.w - 70, h: g.h - 92 }, [0, 1], [0.1, 1])
  const F = p.frame
  const q = stableFraction(phi)

  const chrome = drawAxes(g, p, {
    xTicks: [0, 0.25, 0.5, 0.75, 1],
    yTicks: [0.2, 0.5, 0.8],
    xLabel: 'state fraction s',
    yLabel: 'feedback Φ',
  })

  /* Bistable wash: above the pitchfork the outer branches bound the region
     where both s* are stable. */
  if (mode === 'swarm') {
    c.save()
    c.fillStyle = Plot.tint(C.system, 0.2, 0.06)
    c.beginPath()
    for (let i = 0; i <= 40; i++) {
      const ph = 0.5 + (i / 40) * 0.5
      const edge = stableFraction(ph)
      if (i === 0) c.moveTo(p.x(edge), p.y(ph))
      else c.lineTo(p.x(edge), p.y(ph))
    }
    for (let i = 40; i >= 0; i--) {
      const ph = 0.5 + (i / 40) * 0.5
      c.lineTo(p.x(1 - stableFraction(ph)), p.y(ph))
    }
    c.closePath()
    c.fill()
    c.restore()
  }

  /* The Φ = 0.5 threshold: the pitchfork sits on this line. It is a guide,
     so it stays in the structural rule colour, never a data colour. */
  c.save()
  c.strokeStyle = C.rule
  c.lineWidth = L.hair
  c.setLineDash([5, 4])
  c.beginPath()
  c.moveTo(F.left, Math.round(p.y(0.5)) + 0.5)
  c.lineTo(F.right, Math.round(p.y(0.5)) + 0.5)
  c.stroke()
  c.restore()

  /* Every static text box that already exists on the plate starts in the
     avoid list, so no label may land on the claim or the axis titles. */
  const avoid: Array<LabelBox> = [...chrome]

  /* Every stroke of the equilibrium locus is fed to the label solver as small
     boxes: serif and mono are wider than Inter, and a label must not land on a
     branch. */
  const branch = (
    points: ReadonlyArray<readonly [number, number]>,
    color: string,
    dash: ReadonlyArray<number> = [],
  ): void => {
    strokePath(
      c,
      points.map(([s, ph]): readonly [number, number] => [p.x(s), p.y(ph)]),
      color,
      L.data,
      dash,
    )
    let prevX = Number.NaN
    let prevY = Number.NaN
    points.forEach(([s, ph]) => {
      const x = p.x(s)
      const y = p.y(ph)
      if (!Number.isNaN(prevX) && !Number.isNaN(prevY)) {
        avoid.push({
          left: Math.min(prevX, x) - 2,
          top: Math.min(prevY, y) - 2,
          width: Math.abs(x - prevX) + 4,
          height: Math.abs(y - prevY) + 4,
        })
      }
      prevX = x
      prevY = y
    })
  }

  const outerBranch = (side: 1 | -1): ReadonlyArray<readonly [number, number]> => {
    const points: Array<readonly [number, number]> = []
    for (let i = 0; i <= 60; i++) {
      const ph = 0.5 + (i / 60) * 0.5
      const edge = stableFraction(ph)
      points.push([side === 1 ? edge : 1 - edge, ph])
    }
    return points
  }

  if (mode === 'swarm') {
    branch([[0.5, 0.1], [0.5, 0.5]], C.system)
    branch([[0.5, 0.5], [0.5, 1]], C.ink, [5, 4])
    branch(outerBranch(1), C.system)
    branch(outerBranch(-1), C.system)
  } else if (mode === 'eigen') {
    branch([[0, 0.1], [0, 1]], C.counter, [5, 4])
    branch([[1, 0.1], [1, 1]], C.counter, [5, 4])
    branch([[0.5, 0.1], [0.5, 1]], C.ink, [5, 4])
  } else {
    branch([[0.5, 0.1], [0.5, 1]], C.system)
  }

  /* Current Φ cursor: a neutral guide with a system pip, so labels sitting on
     it stay readable. */
  c.save()
  c.strokeStyle = C.rule
  c.lineWidth = L.hair
  c.beginPath()
  c.moveTo(F.left, Math.round(p.y(phi)) + 0.5)
  c.lineTo(F.right, Math.round(p.y(phi)) + 0.5)
  c.stroke()
  c.fillStyle = C.system
  c.beginPath()
  c.arc(F.left, p.y(phi), 2.5, 0, Math.PI * 2)
  c.fill()
  c.restore()

  type Equilibrium = Readonly<{ s: number; state: 'stable' | 'unstable' | 'absorbing' }>
  const equilibria: Array<Equilibrium> = []
  if (mode === 'eigen') {
    equilibria.push(
      { s: 0, state: 'absorbing' },
      { s: 0.5, state: 'unstable' },
      { s: 1, state: 'absorbing' },
    )
  } else if (mode === 'swarm' && phi > 0.5) {
    equilibria.push(
      { s: q, state: 'stable' },
      { s: 0.5, state: 'unstable' },
      { s: 1 - q, state: 'stable' },
    )
  } else {
    equilibria.push({ s: 0.5, state: 'stable' })
  }

  equilibria.forEach((eq) => {
    const color = eq.state === 'absorbing' ? C.counter : eq.state === 'unstable' ? C.ink : C.system
    marker(c, p.x(eq.s), p.y(phi), color, eq.state !== 'unstable')
    avoid.push({ left: p.x(eq.s) - 4, top: p.y(phi) - 4, width: 8, height: 8 })
  })

  /* The claim is part of the plate's static text: draw it first, then let the
     label solver dodge it along with the axes. */
  const shortClaim =
    mode === 'eigen'
      ? 'Eigen urn: absorbing at 0 and 1'
      : mode === 'ehrenfest'
        ? 'Ehrenfest urn: oscillates around 0.50'
        : phi > 0.5
          ? `Φ = ${phi.toFixed(2)}: stable at ${q.toFixed(2)} and ${(1 - q).toFixed(2)}`
          : `Φ = ${phi.toFixed(2)}: stable at 0.50`
  const claim =
    mode === 'eigen'
      ? 'Eigen urn: pure positive feedback; s = 0 and 1 are absorbing traps.'
      : mode === 'ehrenfest'
        ? 'Ehrenfest urn: pure negative feedback; s oscillates around 0.50.'
        : phi > 0.5
          ? `Φ = ${phi.toFixed(2)} > 0.5: two stable equilibria at s* = ${q.toFixed(2)} and ${(1 - q).toFixed(2)}; neither absorbing.`
          : `Φ = ${phi.toFixed(2)} ≤ 0.5: one stable equilibrium at s = 0.50.`
  avoid.push(...drawClaim(g, compact ? shortClaim : claim))

  const entries: Array<PlaceEntry> = []
  const word = (
    text: string,
    at: readonly [number, number],
    prefer: PlaceEntry['prefer'],
  ): PlaceEntry => ({
    text,
    at,
    color: C.ink,
    prefer,
    font: Plot.SERIF,
    size: Plot.SIZE.tick,
  })
  /* Near the pitchfork the branches enclose the mark: no 8px slot is clear of
     both, and the pinned fallback would collide, so the claim carries the
     values until the branches separate. The same rule decides the word. */
  const separated = 1 - 2 * q >= 0.4
  if (mode === 'swarm' && phi > 0.5) {
    if (separated && !compact) entries.push(word('unstable', [0.5, phi], 'right'))
  } else if (mode === 'eigen') {
    entries.push(word('absorbing', [0, phi], 'right'))
    entries.push(word('unstable', [0.5, phi], 'right'))
    if (!compact) {
      entries.push(word('absorbing', [1, phi], 'left'))
    }
  } else if (mode === 'ehrenfest') {
    entries.push(word('oscillating', [0.5, phi], 'right'))
  }
  const placed = Plot.place(g, { project: p, frame: F, avoid, entries })

  /* Flow arrows get their own lane beside the cursor, on whichever side has
     room. Labels are placed first and win the space, so an arrow that would
     run under text is dropped. */
  const laneY = p.y(phi) + 18 > F.bottom - 6 ? p.y(phi) - 18 : p.y(phi) + 18
  const roots = [0, ...equilibria.map((eq) => eq.s), 1].sort((a, b) => a - b)
  for (let i = 0; i < roots.length - 1; i++) {
    const a = roots[i]
    const b = roots[i + 1]
    if (a === undefined || b === undefined || b - a < 1e-6) continue
    const mid = (a + b) / 2
    const dir = drift(mid, mode, phi) >= 0 ? 1 : -1
    const half = Math.min(14, ((p.x(b) - p.x(a)) / 2) - 8)
    if (half < 6) continue
    const x0 = p.x(mid) - dir * half
    const x1 = p.x(mid) + dir * half
    const lane: LabelBox = {
      left: Math.min(x0, x1) - 2,
      top: laneY - 4,
      width: Math.abs(x1 - x0) + 4,
      height: 8,
    }
    if (placed.some((box) => overlaps(lane, box, 2))) continue
    arrow(c, x0, x1, laneY, C.muted)
  }

  Plot.describe(
    g.canvas,
    claim,
    'Bifurcation diagram of feedback Φ against state fraction s, with stable branches solid, unstable branches dashed, and the current operating point marked.',
  )
}

/* ---- Trajectories ------------------------------------------------------ */

const drawTraj = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const C = Plot.COLOR
  const S = Plot.SIZE
  const L = Plot.LINE
  const c = g.ctx
  const mode = stringParam(params, 'urn-mode', 'swarm')
  const phi = numberParam(params, 'urn-phi', 0.75)
  const N = numberParam(params, 'urn-n', 64)
  const steps = 200
  const random = rng(101)
  const compact = Plot.compact(g)
  const q = stableFraction(phi)

  /* Same draws, same order as the source: the generator is consumed only by
     the simulation loop, and the full run is always simulated. The frame only
     chooses how much of it is shown, so every frame sees identical paths. */
  const paths: Array<Array<readonly [number, number]>> = []
  const hits: Array<Readonly<{ t: number; s: number }>> = []
  for (let run = 0; run < 5; run++) {
    let a = mode === 'ehrenfest' ? N : Math.round(N / 2)
    const path: Array<readonly [number, number]> = []
    for (let t = 0; t <= steps; t++) {
      const s = a / N
      path.push([t, s])
      if (t > 0 && t % 20 === 0 && run === 0) hits.push({ t, s })
      if (t < steps) {
        const da = random() < s
        const pos = random() < pfb(s, mode, phi)
        if (pos) {
          if (da && a < N) a++
          else if (!da && a > 0) a--
        } else if (da && a > 0) {
          a--
        } else if (!da && a < N) {
          a++
        }
      }
    }
    paths.push(path)
  }

  const shown = Math.max(2, Math.ceil((steps + 1) * frameT(frame)))

  const p = plane({ x: 52, y: 40, w: g.w - 70, h: g.h - 92 }, [0, steps], [-0.04, 1.04])
  const chrome = drawAxes(g, p, {
    xTicks: [0, 50, 100, 150, 200],
    yTicks: [0, 0.25, 0.5, 0.75, 1],
    xLabel: 'draws [count]',
    yLabel: 'state fraction s',
  })

  paths.forEach((path, run) => {
    strokePath(
      c,
      path.slice(0, shown),
      run === 0 ? C.system : Plot.tint(C.system, 0.3, 0.45),
      run === 0 ? L.data : Math.max(2, L.data - 0.5),
    )
  })

  const visible = hits.filter((hit) => hit.t < shown)
  visible.forEach((hit) => {
    c.save()
    c.fillStyle = C.system
    c.beginPath()
    c.arc(p.x(hit.t), p.y(hit.s), 2.5, 0, Math.PI * 2)
    c.fill()
    c.restore()
  })

  /* Every path segment and sample point is a mark the label must dodge. */
  const avoid: Array<LabelBox> = [...chrome]
  paths.forEach((path) => {
    for (let i = 1; i < Math.min(shown, path.length); i++) {
      const a = path[i - 1]
      const b = path[i]
      if (!a || !b) continue
      const ax = p.x(a[0])
      const ay = p.y(a[1])
      const bx = p.x(b[0])
      const by = p.y(b[1])
      avoid.push({
        left: Math.min(ax, bx) - 1,
        top: Math.min(ay, by) - 1,
        width: Math.abs(bx - ax) + 2,
        height: Math.abs(by - ay) + 2,
      })
    }
  })
  visible.forEach((hit) => {
    avoid.push({ left: p.x(hit.t) - 3, top: p.y(hit.s) - 3, width: 6, height: 6 })
  })

  /* Entropy and switch count are read at the frame's time, so the readout
     never describes draws the reader cannot see. */
  let sum = 0
  let switches = 0
  paths.forEach((path) => {
    const end = path[Math.min(shown, path.length) - 1]
    sum += entropy(end ? end[1] : 0.5)
    let prev = 0
    for (let i = 0; i < Math.min(shown, path.length); i++) {
      const s = path[i]?.[1] ?? 0.5
      const side = s > 0.62 ? 1 : s < 0.38 ? -1 : 0
      if (side && prev && side !== prev) switches++
      if (side) prev = side
    }
  })

  const stats = `H = ${(sum / 5).toFixed(2)} bits · ${switches} switches`
  const showStats = !compact && g.w >= 760
  if (showStats) {
    Plot.text(c, stats, g.w - 14, 15, {
      size: S.tick,
      color: NOTE,
      align: 'right',
      font: Plot.MONO,
      weight: 400,
    })
    avoid.push(
      textBox(c, stats, g.w - 14, 15, {
        size: S.tick,
        align: 'right',
        font: Plot.MONO,
        weight: 400,
      }),
    )
  }

  const shortClaim =
    mode === 'eigen'
      ? 'Eigen: runs freeze at 0 or 1'
      : mode === 'ehrenfest'
        ? 'Ehrenfest: runs mix around 0.50'
        : phi > 0.5
          ? `Φ = ${phi.toFixed(2)}: runs settle at ${q.toFixed(2)} or ${(1 - q).toFixed(2)}`
          : `Φ = ${phi.toFixed(2)}: runs mix around 0.50`
  const claim =
    mode === 'eigen'
      ? 'Eigen urn: runs freeze at the absorbing states s = 0 or 1.'
      : mode === 'ehrenfest'
        ? 'Ehrenfest urn: runs mix around s = 0.50; no consensus forms.'
        : phi > 0.5
          ? `Swarm urn · Φ = ${phi.toFixed(2)}: runs settle near s* = ${q.toFixed(2)} or ${(1 - q).toFixed(2)} and occasionally switch.`
          : `Swarm urn · Φ = ${phi.toFixed(2)}: runs mix around s = 0.50.`
  avoid.push(
    ...drawClaim(
      g,
      compact ? shortClaim : claim,
      showStats ? measure(c, stats, S.tick, 400, Plot.MONO) + 24 : 0,
    ),
  )

  /* The corridor at s = 0.5 is the separatrix: when every run is clear of it,
     name it there. The label only appears when 0.5 is actually unstable. */
  const corridor = (): number | null => {
    if (compact) return null
    for (let t = 40; t < Math.min(steps - 20, shown - 8); t += 4) {
      const clear = paths.every((path) => {
        const point = path[t]
        return point ? Math.abs(point[1] - 0.5) > 0.1 : true
      })
      if (clear) return t
    }
    return null
  }
  const tc = corridor()
  if (tc !== null) {
    c.save()
    c.strokeStyle = C.ink
    c.lineWidth = L.data - 0.5
    c.beginPath()
    c.arc(p.x(tc), p.y(0.5), 3, 0, Math.PI * 2)
    c.stroke()
    c.restore()
    const mark: LabelBox = { left: p.x(tc) - 4, top: p.y(0.5) - 4, width: 8, height: 8 }
    const side = paths.reduce((total, path) => total + (path[tc]?.[1] ?? 0.5), 0) / paths.length
    Plot.place(g, {
      project: p,
      frame: p.frame,
      avoid: [...avoid, mark],
      entries: [
        {
          text: 'unstable',
          at: [tc, 0.5],
          color: C.ink,
          prefer: side > 0.5 ? 'below' : 'above',
          font: Plot.SERIF,
          size: Plot.SIZE.tick,
        },
      ],
    })
  }

  Plot.describe(
    g.canvas,
    claim,
    'Five stochastic state-fraction trajectories; the first run is solid with its 20-draw samples marked.',
  )
}

/* ---- Buffon nest ------------------------------------------------------- */

const intersect = (a: Point, b: Point, e: Point, f: Point): Point | null => {
  const den = (a.x - b.x) * (e.y - f.y) - (a.y - b.y) * (e.x - f.x)
  if (Math.abs(den) < 1e-8) return null
  const t = ((a.x - e.x) * (e.y - f.y) - (a.y - e.y) * (e.x - f.x)) / den
  const u = -((a.x - b.x) * (a.y - e.y) - (a.y - b.y) * (a.x - e.x)) / den
  if (!(t > 0 && t < 1 && u > 0 && u < 1)) return null
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }
}

const drawBuffon = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const C = Plot.COLOR
  const S = Plot.SIZE
  const L = Plot.LINE
  const c = g.ctx
  const compact = Plot.compact(g)
  const parsed = Number(stringParam(params, 'nest-size', '1'))
  const factor = Number.isFinite(parsed) && parsed > 0 ? parsed : 1
  const target = numberParam(params, 'bf-len', 900)
  const random = rng(2026)
  const rw = 4 * Math.sqrt(factor)
  const rh = 2 * Math.sqrt(factor)
  const x0 = -rw / 2
  const y0 = -rh / 2

  /* A reflecting random walk inside the nest rectangle, one Visit. */
  const walk = (): ReadonlyArray<Point> => {
    const first: Point = { x: x0 + random() * rw, y: y0 + random() * rh }
    const points: Array<Point> = [first]
    let x = first.x
    let y = first.y
    let ang = random() * Math.PI * 2
    const n = Math.floor(target / 14)
    for (let i = 0; i < n; i++) {
      ang += (random() - 0.5) * 0.65
      let nx = x + Math.cos(ang) * 0.11
      let ny = y + Math.sin(ang) * 0.11
      if (nx < x0 + 0.03 || nx > x0 + rw - 0.03) {
        ang = Math.PI - ang
        nx = Math.max(x0 + 0.03, Math.min(x0 + rw - 0.03, nx))
      }
      if (ny < y0 + 0.03 || ny > y0 + rh - 0.03) {
        ang = -ang
        ny = Math.max(y0 + 0.03, Math.min(y0 + rh - 0.03, ny))
      }
      x = nx
      y = ny
      points.push({ x, y })
    }
    return points
  }

  /* Both visits always run in full, so the seed's draws are the same on every
     frame; the frame only decides how much of each trail is visible. A
     crossing counts once both of its segments are on screen. */
  const v1 = walk()
  const v2 = walk()
  const hits: Array<Readonly<{ x: number; y: number; i: number; j: number }>> = []
  for (let i = 0; i < v1.length - 1; i++) {
    for (let j = 0; j < v2.length - 1; j++) {
      const a = v1[i]
      const b = v1[i + 1]
      const e = v2[j]
      const f = v2[j + 1]
      if (!a || !b || !e || !f) continue
      const hit = intersect(a, b, e, f)
      if (hit) hits.push({ ...hit, i, j })
    }
  }

  const shown = Math.max(2, Math.ceil(v1.length * frameT(frame)))
  const visible = hits.filter((hit) => hit.i + 1 < shown && hit.j + 1 < shown)

  const trueA = rw * rh
  /* Mallon & Franks need the lengths actually walked, not a fudge factor:
     reflections shorten a step, and only the visible part is counted. */
  const walked = (points: ReadonlyArray<Point>): number => {
    let total = 0
    for (let i = 0; i < Math.min(shown, points.length) - 1; i++) {
      const a = points[i]
      const b = points[i + 1]
      if (a && b) total += Math.hypot(b.x - a.x, b.y - a.y)
    }
    return total
  }
  const len1 = walked(v1)
  const len2 = walked(v2)
  const est = visible.length ? (2 * len1 * len2) / (visible.length * Math.PI) : Infinity
  const error = Number.isFinite(est) ? ((est - trueA) / trueA) * 100 : Number.NaN
  const estText = Number.isFinite(est) ? `${est.toFixed(2)} m²` : 'undefined'

  /* The nest drawing keeps the kernel's single honest scale; the box is sized
     to the nest aspect so the drawing fills it, and the spare width becomes a
     readout rail on wide plates. */
  const aspect = 4.8 / 2.9
  const availW = g.w - 70
  const availH = g.h - 92
  const boxW = compact ? availW : Math.min(availW, availH * aspect)
  const boxH = boxW / aspect
  const hasRail = !compact && g.w - (52 + boxW + 32) - 24 >= 170
  const box: Box = {
    x: compact || hasRail ? 52 : 52 + (availW - boxW) / 2,
    y: 40,
    w: boxW,
    h: boxH,
  }
  const p = uniform(g, box, [-2.4, 2.4], [-1.45, 1.45])
  const F = p.frame

  const chrome = drawAxes(g, p, {
    xTicks: [-2, 0, 2],
    yTicks: [-1, 0, 1],
    xLabel: 'x [m]',
    yLabel: 'y [m]',
    xLabelY: compact ? F.bottom + 42 : g.h - 2,
  })

  /* Nest boundary and the parallel probe lines the scouts sample: chrome,
     hairline, structural rule colour. */
  c.save()
  c.strokeStyle = C.rule
  c.lineWidth = L.hair
  c.strokeRect(p.x(x0), p.y(y0 + rh), rw * p.k, rh * p.k)
  c.globalAlpha = 0.6
  for (let x = x0 + 0.2; x < x0 + rw; x += 0.2) {
    c.beginPath()
    c.moveTo(p.x(x), p.y(y0))
    c.lineTo(p.x(x), p.y(y0 + rh))
    c.stroke()
  }
  c.restore()

  const drawWalk = (
    points: ReadonlyArray<Point>,
    color: string,
    dash?: ReadonlyArray<number>,
  ): void => {
    strokePath(
      c,
      points.slice(0, shown).map((point): readonly [number, number] => [p.x(point.x), p.y(point.y)]),
      color,
      L.data,
      dash,
    )
  }
  drawWalk(v1, C.system)
  drawWalk(v2, C.counter, [6, 4])

  visible.forEach((hit) => {
    c.save()
    c.strokeStyle = C.reference
    c.lineWidth = L.data - 0.5
    c.beginPath()
    c.arc(p.x(hit.x), p.y(hit.y), 3.5, 0, Math.PI * 2)
    c.stroke()
    c.restore()
  })

  /* Direct labels live in the two nest margins. The anchor is the mark, so the
     leader points at it, while the frame is the margin strip: the solver
     clamps the text out of the tangle. Visit labels get a narrower frame so
     they never collide with the nest and probe-line labels. */
  const first1 = v1[0]
  const first2 = v2[0]
  const nestTop = p.y(y0 + rh)
  const nestBottom = p.y(y0)
  const topStrip: Frame = { left: F.left, right: F.right, top: F.top, bottom: nestTop - 8 }
  const bottomStrip: Frame = {
    left: F.left,
    right: F.right,
    top: nestBottom + 8,
    bottom: F.bottom,
  }
  const claim = visible.length
    ? `${visible.length} crossings → Â = ${estText}${compact ? '' : ` (true ${trueA.toFixed(2)} m²)`}`
    : 'No crossings → Â undefined; run a longer path'
  const claimBoxes = drawClaim(g, claim)

  const marginAvoid: Array<LabelBox> = [...chrome, ...claimBoxes]

  /* The probe-line note, the rail and the phone readout are static text too:
     solve the margin labels against all of them, not only against each other. */
  const probeNote = compact ? null : 'probe lines'
  if (probeNote) {
    const noteY = nestBottom + 18
    Plot.text(c, probeNote, F.left + 2, noteY, {
      size: S.tick,
      color: NOTE,
      font: Plot.SERIF,
      weight: 300,
    })
    marginAvoid.push(
      textBox(c, probeNote, F.left + 2, noteY, {
        size: S.tick,
        font: Plot.SERIF,
        weight: 300,
      }),
    )
  }

  const rx = box.x + box.w + 32
  const rail: ReadonlyArray<
    Readonly<{ text: string; color: string; y: number; weight: number; font: string }>
  > = hasRail
    ? [
        { text: 'AREA FROM CROSSINGS', color: C.ink, y: 52, weight: 600, font: Plot.SERIF },
        { text: 'Â = 2 L₁ L₂ / (n π)', color: C.ink, y: 76, weight: 400, font: Plot.MONO },
        { text: `n = ${visible.length} crossings`, color: C.ink, y: 104, weight: 400, font: Plot.MONO },
        { text: `L₁ = ${len1.toFixed(2)} m · L₂ = ${len2.toFixed(2)} m`, color: NOTE, y: 126, weight: 400, font: Plot.MONO },
        { text: `Â = ${estText}`, color: C.ink, y: 148, weight: 400, font: Plot.MONO },
        { text: `true A = ${trueA.toFixed(2)} m²`, color: NOTE, y: 170, weight: 400, font: Plot.MONO },
        {
          text: `error = ${Number.isFinite(error) ? `${error.toFixed(1)}%` : 'n/a'}`,
          color: NOTE,
          y: 192,
          weight: 400,
          font: Plot.MONO,
        },
      ]
    : []
  rail.forEach((row) => {
    Plot.text(c, row.text, rx, row.y, {
      size: S.tick,
      color: row.color,
      weight: row.weight,
      font: row.font,
    })
    marginAvoid.push(
      textBox(c, row.text, rx, row.y, { size: S.tick, weight: row.weight, font: row.font }),
    )
  })

  const compactNote = compact
    ? `true A = ${trueA.toFixed(2)} m² · error ${Number.isFinite(error) ? `${error.toFixed(1)}%` : 'n/a'}`
    : null
  if (compactNote) {
    const noteY = F.bottom + 66
    Plot.text(c, compactNote, F.left, noteY, {
      size: S.tick,
      color: NOTE,
      font: Plot.MONO,
      weight: 400,
    })
    marginAvoid.push(
      textBox(c, compactNote, F.left, noteY, {
        size: S.tick,
        font: Plot.MONO,
        weight: 400,
      }),
    )
  }

  const marginLabel = (
    text: string,
    anchor: readonly [number, number],
    strip: Frame,
    prefer: 'above' | 'below',
  ): void => {
    const placed = Plot.place(g, {
      project: p,
      frame: strip,
      avoid: marginAvoid,
      entries: [{ text, at: anchor, color: C.ink, prefer, font: Plot.SERIF, size: Plot.SIZE.tick }],
    })
    marginAvoid.push(...placed)
  }
  const trailStrip = (strip: Frame): Frame => ({ ...strip, left: p.x(0.55) })
  marginLabel('nest', [x0 + 0.05, y0 + rh], topStrip, 'above')
  if (first1) {
    marginLabel('visit 1', [first1.x, first1.y], trailStrip(topStrip), 'above')
  }
  if (first2) {
    marginLabel('visit 2', [first2.x, first2.y], trailStrip(bottomStrip), 'below')
  }

  Plot.describe(
    g.canvas,
    claim,
    'Nest rectangle with probe lines, two scout trails, and every local crossing marked.',
  )
}

/* ---- Specs ------------------------------------------------------------- */

const urnControls: ReadonlyArray<FigureControl> = [
  {
    kind: 'Radio',
    name: 'urn-mode',
    label: 'Urn model',
    options: [
      { value: 'swarm', label: 'Swarm Urn' },
      { value: 'ehrenfest', label: 'Ehrenfest' },
      { value: 'eigen', label: 'Eigen / Maj.' },
    ],
  },
  {
    kind: 'Slider',
    id: 'urn-phi',
    label: 'Feedback Φ',
    min: 0.1,
    max: 1,
    step: 0.05,
    value: 0.75,
    unit: '',
  },
]

/* Toy-box alternative: the pitchfork as playground hills. Stable equilibria
   are dips where a ball rests (green flags), the unstable middle is a
   hilltop (coral flag), splitting open as Φ crosses 0.5. A big Φ gauge
   carries the same number the slider and storyboard carry. */
const drawAltPhase = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const c = g.ctx
  const mode = stringParam(params, 'urn-mode', 'swarm')
  const slider = numberParam(params, 'urn-phi', PHI_DEFAULT)
  const phi = Math.abs(slider - PHI_DEFAULT) < 1e-9 ? lerp(0.28, 0.8, frameT(frame)) : slider

  altBackground(g, '#fdf2f8', '#fef9c3', {
    seed: 6,
    speckles: 44,
    speckleColor: '#ec4899',
    maxR: 2,
  })
  titleBlock(g, 'Feedback Φ · pitchfork at 0.5', 'Playground Hills', { accent: TOY.coral })

  const stables: number[] =
    mode === 'ehrenfest'
      ? [0.5]
      : mode === 'eigen'
        ? [0.03, 0.97]
        : phi > 0.5
          ? [stableFraction(phi), 1 - stableFraction(phi)]
          : [0.5]
  const unstable = mode === 'swarm' && phi > 0.5 ? 0.5 : null

  const box = { x: 24, y: 92, w: g.w - 48, h: Math.max(130, g.h - 140) }
  const p = makeProject(box, [0, 1], [0, 1])
  const gauss = (s: number, mu: number, sig: number): number =>
    Math.exp(-((s - mu) * (s - mu)) / (2 * sig * sig))
  /* Valley profile: dips where the ball rests, a hilltop at the unstable
     middle when the pitchfork has split. */
  const surf = (s: number): number => {
    let hgt = 0.62
    stables.forEach((q) => {
      hgt -= 0.34 * gauss(s, q, 0.13)
    })
    if (unstable !== null) hgt += 0.3 * gauss(s, unstable, 0.15)
    return hgt
  }
  const baseY = box.y + box.h
  const pts: Array<readonly [number, number]> = []
  for (let i = 0; i <= 80; i++) {
    const s = i / 80
    pts.push([p.x(s), baseY - surf(s) * box.h])
  }
  toyPanel(g, box.x, box.y, box.w, box.h, 'rgba(255,254,255,0.55)', 14)
  c.save()
  c.globalAlpha = 0.75
  c.fillStyle = '#bbf7d0'
  c.beginPath()
  pts.forEach((pt, i) => {
    if (i === 0) c.moveTo(pt[0], pt[1])
    else c.lineTo(pt[0], pt[1])
  })
  const lastPt = pts[pts.length - 1]
  const firstPt = pts[0]
  if (lastPt && firstPt) {
    c.lineTo(lastPt[0], baseY - 4)
    c.lineTo(firstPt[0], baseY - 4)
  }
  c.closePath()
  c.fill()
  c.restore()
  chunkPath(g, pts, TOY.teal, 5)

  const flag = (s: number, color: string, label: string, above: boolean): void => {
    const fx = p.x(s)
    const fy = baseY - surf(s) * box.h
    c.save()
    c.strokeStyle = TOY.ink
    c.lineWidth = 2.5
    c.beginPath()
    c.moveTo(fx, fy)
    c.lineTo(fx, fy - (above ? 26 : 22))
    c.stroke()
    c.fillStyle = color
    c.beginPath()
    c.moveTo(fx, fy - (above ? 26 : 22))
    c.lineTo(fx + 15, fy - (above ? 21 : 17))
    c.lineTo(fx, fy - (above ? 16 : 12))
    c.closePath()
    c.fill()
    c.stroke()
    c.restore()
    const ly = above ? fy - 30 : baseY + 20
    c.save()
    c.font = '700 12px Georgia, serif'
    const lw = c.measureText(label).width
    rr(g, fx + 4 - lw / 2 - 6, ly - 13, lw + 12, 18, 9)
    c.fillStyle = 'rgba(255,255,255,0.8)'
    c.fill()
    c.restore()
    sceneText(g, label, fx + 4, ly, {
      size: 12,
      weight: 700,
      align: 'center',
      color,
    })
  }
  stables.forEach((q) => flag(q, '#16a34a', 'stable', true))
  if (unstable !== null) flag(unstable, TOY.coral, 'unstable hilltop', true)

  /* Resting ball in a dip, plus the noisy hop between dips when split. */
  const ballS = stables[0] ?? 0.5
  toyDot(g, p.x(ballS), baseY - surf(ballS) * box.h - 9, 8, TOY.coral)
  if (stables.length > 1 && frameT(frame) > 0.6) {
    const a = stables[0] ?? 0.5
    const b = stables[1] ?? 0.5
    const hop: Array<readonly [number, number]> = []
    for (let i = 0; i <= 24; i++) {
      const u = i / 24
      const s = a + (b - a) * u
      hop.push([p.x(s), baseY - surf(s) * box.h - 24 - Math.sin(u * Math.PI) * 34])
    }
    chunkPath(g, hop, TOY.violet, 3, { dash: [7, 6] })
    sceneText(g, 'noise hops', p.x(a) + 64, baseY - surf(a) * box.h - 62, {
      size: 12,
      weight: 700,
      align: 'center',
      color: '#6d28d9',
    })
  }

  /* Φ gauge, top-right in the sky. */
  const gx = g.w - 76
  const gy = 124
  c.save()
  c.beginPath()
  c.arc(gx, gy, 27, Math.PI * 0.75, Math.PI * 2.25)
  c.strokeStyle = '#e2e8f0'
  c.lineWidth = 7
  c.lineCap = 'round'
  c.stroke()
  const frac = clamp01((phi - 0.1) / 0.9)
  c.beginPath()
  c.arc(gx, gy, 27, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * frac))
  c.strokeStyle = phi > 0.5 ? TOY.coral : TOY.sky
  c.stroke()
  const na = Math.PI * (0.75 + 1.5 * frac)
  c.beginPath()
  c.arc(gx + 20 * Math.cos(na), gy + 20 * Math.sin(na), 5, 0, Math.PI * 2)
  c.fillStyle = TOY.ink
  c.fill()
  c.restore()
  sceneText(g, `Φ = ${phi.toFixed(2)}`, gx, gy + 44, {
    size: 13,
    weight: 700,
    font: 'mono',
    align: 'center',
  })
  sceneText(g, 'share on side A (s) →', box.x + box.w / 2, g.h - 10, {
    size: 12,
    weight: 600,
    font: 'mono',
    align: 'center',
    color: '#475569',
  })
  void mode
}

export const phaseFigure: FigureSpec = {
  id: 'canvas-phase',
  title: 'Feedback above Φ = 0.5 splits consensus into two stable states',
  summary: 'Phase diagram of urn fraction and feedback probability.',
  controls: urnControls,
  frames: [
    {
      t: 0,
      caption:
        'Below Φ = 0.5 the tie is the only stable state, so every starting fraction drains into s = 0.50.',
    },
    {
      t: 0.5,
      caption:
        'Crossing Φ = 0.5 splits the tie: the pitchfork opens and the middle branch turns unstable.',
    },
    {
      t: 0.75,
      caption:
        'The outer branches are stable and symmetric, so the swarm holds near one of the two consensuses.',
    },
    {
      t: 1,
      caption:
        'Nothing is absorbing: state-dependent feedback lets noise switch the swarm between the two sides.',
    },
  ],
  height: (cssWidth) => (cssWidth < 560 ? 330 : 285),
  draw: drawPhase,
  alt: { title: 'Playground Hills — toy pitchfork', draw: drawAltPhase },
}

/* Toy-box alternative: the five urn runs as water slides pouring off one
   spring rail. Same seeded runs, same frame window; the stable pools are
   green bands and the tie is a coral guide rope. */
const drawAltTraj = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const c = g.ctx
  const mode = stringParam(params, 'urn-mode', 'swarm')
  const phi = numberParam(params, 'urn-phi', 0.75)
  const N = numberParam(params, 'urn-n', 64)
  const steps = 200
  const random = rng(101)
  const q = stableFraction(phi)

  const paths: Array<Array<readonly [number, number]>> = []
  for (let run = 0; run < 5; run++) {
    let a = mode === 'ehrenfest' ? N : Math.round(N / 2)
    const path: Array<readonly [number, number]> = []
    for (let t = 0; t <= steps; t++) {
      const s = a / N
      path.push([t, s])
      if (t < steps) {
        const da = random() < s
        const pos = random() < pfb(s, mode, phi)
        if (pos) {
          if (da && a < N) a++
          else if (!da && a > 0) a--
        } else if (da && a > 0) {
          a--
        } else if (!da && a < N) {
          a++
        }
      }
    }
    paths.push(path)
  }

  altBackground(g, '#e0f2fe', '#ecfccb', {
    seed: 8,
    speckles: 40,
    speckleColor: '#0ea5e9',
    maxR: 2,
  })
  titleBlock(g, `Stochastic urn runs · N = ${N} · Φ = ${phi.toFixed(2)}`, 'Five Water Slides', {
    accent: TOY.sky,
  })

  const box = { x: 24, y: 86, w: g.w - 48, h: Math.max(130, g.h - 116) }
  const p = makeProject(box, [0, steps], [-0.04, 1.04])
  toyPanel(g, box.x, box.y, box.w, box.h, 'rgba(255,255,255,0.65)', 14)

  if (mode === 'swarm' && phi > 0.5) {
    ;[q, 1 - q].forEach((s) => {
      c.save()
      c.globalAlpha = 0.3
      c.fillStyle = TOY.green
      rr(g, box.x + 6, p.y(s) - 8, box.w - 12, 16, 8)
      c.fill()
      c.restore()
    })
    sceneText(g, 'stable pools', box.x + box.w - 10, p.y(1 - q) - 14, {
      size: 12,
      weight: 700,
      align: 'right',
      color: '#15803d',
    })
  }
  chunkPath(
    g,
    [
      [box.x + 4, p.y(0.5)],
      [box.x + box.w - 4, p.y(0.5)],
    ],
    TOY.coral,
    2.5,
    { dash: [8, 6], alpha: 0.7 },
  )
  sceneText(g, 'tie line', box.x + 10, p.y(0.5) - 8, {
    size: 12,
    weight: 700,
    color: TOY.coral,
  })

  const shown = Math.max(2, Math.ceil((steps + 1) * frameT(frame)))
  paths.forEach((path, run) => {
    const pts = path
      .slice(0, shown)
      .map((q2) => [p.x(q2[0]), p.y(q2[1])] as const)
    chunkPath(g, pts, CANDY[run % CANDY.length] ?? TOY.sky, run === 0 ? 6 : 4.5)
    const endPt = pts[pts.length - 1]
    if (endPt) {
      toyDot(g, endPt[0], endPt[1], run === 0 ? 7 : 5.5, CANDY[run % CANDY.length] ?? TOY.sky)
      sceneText(g, String(run + 1), endPt[0] - 13, endPt[1] - 9, {
        size: 12,
        weight: 700,
        align: 'center',
      })
    }
  })
  toyDot(g, box.x + 8, p.y(0.5), 8, TOY.sky)
  sceneText(g, 'spring · all start tied', box.x + 12, box.y + 20, {
    size: 12,
    weight: 700,
    color: '#0369a1',
  })
  sceneText(g, '200 draws →', box.x + box.w - 6, g.h - 10, {
    size: 12,
    weight: 600,
    font: 'mono',
    align: 'right',
    color: '#475569',
  })
}

export const trajFigure: FigureSpec = {
  id: 'canvas-traj',
  title: 'Stochastic urn runs settle at the stable states and occasionally switch',
  summary: 'Five stochastic urn trajectories with marked self intersections and area estimate.',
  controls: [
    ...urnControls,
    {
      kind: 'Slider',
      id: 'urn-n',
      label: 'Swarm size N',
      min: 16,
      max: 200,
      step: 8,
      value: 64,
      unit: '',
    },
  ],
  frames: [
    {
      t: 0.1,
      caption: 'All five runs start at s = 0.50, where the first draws are nearly fair.',
    },
    {
      t: 0.35,
      caption: 'Positive feedback pulls the runs apart: three climb above the tie, two fall below.',
    },
    {
      t: 0.7,
      caption:
        'Three runs hold the upper state, one reaches the lower state, and one stays near the tie.',
    },
    {
      t: 1,
      caption:
        'The lower run climbs back to the tie: state-dependent feedback keeps both states reachable.',
    },
  ],
  height: (cssWidth) => (cssWidth < 560 ? 330 : 285),
  draw: drawTraj,
  alt: { title: 'Five Water Slides — toy urn runs', draw: drawAltTraj },
}

/* Toy-box alternative: the two scout walks as bumblebee loops over a
   flowerbed. Crossings are star stickers, and the running area estimate
   rides on a big dial — the same walked lengths and the same estimator
   Â = 2L₁L₂/(π·crossings) as the plate above. */
const drawAltBuffon = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const c = g.ctx
  const parsed = Number(stringParam(params, 'nest-size', '1'))
  const factor = Number.isFinite(parsed) && parsed > 0 ? parsed : 1
  const target = numberParam(params, 'bf-len', 900)
  const random = rng(2026)
  const rw = 4 * Math.sqrt(factor)
  const rh = 2 * Math.sqrt(factor)
  const x0 = -rw / 2
  const y0 = -rh / 2

  const walk = (): Array<Point> => {
    const first: Point = { x: x0 + random() * rw, y: y0 + random() * rh }
    const points: Array<Point> = [first]
    let x = first.x
    let y = first.y
    let ang = random() * Math.PI * 2
    const n = Math.floor(target / 14)
    for (let i = 0; i < n; i++) {
      ang += (random() - 0.5) * 0.65
      let nx = x + Math.cos(ang) * 0.11
      let ny = y + Math.sin(ang) * 0.11
      if (nx < x0 + 0.03 || nx > x0 + rw - 0.03) {
        ang = Math.PI - ang
        nx = Math.max(x0 + 0.03, Math.min(x0 + rw - 0.03, nx))
      }
      if (ny < y0 + 0.03 || ny > y0 + rh - 0.03) {
        ang = -ang
        ny = Math.max(y0 + 0.03, Math.min(y0 + rh - 0.03, ny))
      }
      x = nx
      y = ny
      points.push({ x, y })
    }
    return points
  }
  const v1 = walk()
  const v2 = walk()
  const hits: Array<Readonly<{ x: number; y: number; i: number; j: number }>> = []
  for (let i = 0; i < v1.length - 1; i++) {
    for (let j = 0; j < v2.length - 1; j++) {
      const a = v1[i]
      const b = v1[i + 1]
      const e = v2[j]
      const f = v2[j + 1]
      if (!a || !b || !e || !f) continue
      const hit = intersect(a, b, e, f)
      if (hit) hits.push({ ...hit, i, j })
    }
  }
  const shown = Math.max(2, Math.ceil(v1.length * frameT(frame)))
  const visible = hits.filter((hit) => hit.i + 1 < shown && hit.j + 1 < shown)
  const trueA = rw * rh
  const walked = (points: ReadonlyArray<Point>): number => {
    let total = 0
    for (let i = 0; i < Math.min(shown, points.length) - 1; i++) {
      const a = points[i]
      const b = points[i + 1]
      if (a && b) total += Math.hypot(b.x - a.x, b.y - a.y)
    }
    return total
  }
  const len1 = walked(v1)
  const len2 = walked(v2)
  const est = visible.length ? (2 * len1 * len2) / (visible.length * Math.PI) : Infinity

  altBackground(g, '#fefce8', '#dcfce7', {
    seed: 14,
    speckles: 60,
    speckleColor: '#22c55e',
    maxR: 2.2,
  })
  titleBlock(g, 'Two local walks · area from crossings only', 'Bumblebee Garden', {
    accent: '#d97706',
  })

  const box = { x: 24, y: 84, w: g.w - 48, h: Math.max(140, g.h - 134) }
  const p = makeProject(box, [-2.4, 2.4], [-1.45, 1.45])
  const nx = p.x(x0)
  const ny = p.y(y0 + rh)
  const nw = rw * (box.w / 4.8)
  const nh = rh * (box.h / 2.9)
  rr(g, nx - 8, ny - 8, nw + 16, nh + 16, 18)
  c.fillStyle = '#fef9c3'
  c.fill()
  c.strokeStyle = '#16a34a'
  c.lineWidth = 3.5
  c.stroke()
  /* Flower dots around the bed border. */
  for (let i = 0; i < 26; i++) {
    const fx = nx + (i / 26) * nw
    toyDot(g, fx, ny - 8 + (i % 2 === 0 ? -3 : 3), 3.5, CANDY[i % CANDY.length] ?? TOY.pink)
    toyDot(g, fx, ny + nh + 8 + (i % 2 === 0 ? 3 : -3), 3.5, CANDY[(i + 3) % CANDY.length] ?? TOY.sky)
  }

  const trail = (points: ReadonlyArray<Point>, color: string): void => {
    chunkPath(
      g,
      points.slice(0, shown).map((q) => [p.x(q.x), p.y(q.y)] as const),
      color,
      3.5,
    )
  }
  trail(v1, TOY.amber)
  trail(v2, TOY.sky)

  /* Star stickers at crossings. */
  visible.forEach((hit) => {
    const hx = p.x(hit.x)
    const hy = p.y(hit.y)
    c.save()
    c.strokeStyle = TOY.coral
    c.lineWidth = 2.5
    c.lineCap = 'round'
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 4
      c.beginPath()
      c.moveTo(hx - Math.cos(a) * 7, hy - Math.sin(a) * 7)
      c.lineTo(hx + Math.cos(a) * 7, hy + Math.sin(a) * 7)
      c.stroke()
    }
    c.restore()
    toyDot(g, hx, hy, 3, '#ffffff', { ring: TOY.coral })
  })

  /* Bee heads at the trail ends. */
  const bee = (points: ReadonlyArray<Point>, color: string): void => {
    const end = points[Math.min(shown, points.length) - 1]
    const prev = points[Math.max(0, Math.min(shown, points.length) - 1) - 1]
    if (!end) return
    const ang = prev ? Math.atan2(p.y(end.y) - p.y(prev.y), p.x(end.x) - p.x(prev.x)) : 0
    c.save()
    c.translate(p.x(end.x), p.y(end.y))
    c.rotate(ang)
    c.fillStyle = 'rgba(255,255,255,0.75)'
    c.beginPath()
    c.ellipse(0, -6, 7, 4, -0.5, 0, Math.PI * 2)
    c.fill()
    c.beginPath()
    c.ellipse(4, 5, 10, 6.5, 0, 0, Math.PI * 2)
    c.fillStyle = color === TOY.sky ? '#7dd3fc' : '#fde68a'
    c.fill()
    c.strokeStyle = TOY.ink
    c.lineWidth = 2
    c.stroke()
    c.beginPath()
    c.moveTo(-1, -6)
    c.lineTo(-1, 6)
    c.moveTo(4, -6)
    c.lineTo(4, 6)
    c.stroke()
    c.restore()
  }
  bee(v1, TOY.amber)
  bee(v2, TOY.sky)

  /* Estimate dial with the true area marked beside it. */
  const dx = g.w - 78
  const dy = 122
  toyDot(g, dx, dy, 30, '#ffffff')
  const ratio = Number.isFinite(est) ? Math.max(0.35, Math.min(1.8, est / trueA)) : 1.8
  const na = Math.PI * (0.75 + 1.5 * ((ratio - 0.35) / 1.45))
  c.save()
  c.strokeStyle = TOY.amber
  c.lineWidth = 4
  c.lineCap = 'round'
  c.beginPath()
  c.moveTo(dx, dy)
  c.lineTo(dx + 22 * Math.cos(na), dy + 22 * Math.sin(na))
  c.stroke()
  c.restore()
  toyDot(g, dx, dy, 4, TOY.ink)
  sceneText(g, Number.isFinite(est) ? `est ${est.toFixed(1)} m²` : 'est —', dx, dy + 48, {
    size: 12,
    weight: 700,
    font: 'mono',
    align: 'center',
  })
  sceneText(g, `true ${trueA.toFixed(1)} m²`, dx, dy + 63, {
    size: 12,
    weight: 600,
    font: 'mono',
    align: 'center',
    color: '#475569',
  })
  sceneText(
    g,
    `${visible.length} crossings · walks ${len1.toFixed(1)} + ${len2.toFixed(1)} m`,
    24,
    g.h - 10,
    { size: 12, weight: 600, font: 'mono', color: '#475569' },
  )
}

export const buffonFigure: FigureSpec = {
  id: 'canvas-buffon',
  title: 'Self-trail crossings estimate nest area from purely local walks',
  summary: 'Two scout paths cross inside a nest; crossings estimate nest area.',
  controls: [
    {
      kind: 'Radio',
      name: 'nest-size',
      label: 'Nest size',
      options: [
        { value: '1.0', label: 'Standard nest (100%)' },
        { value: '0.625', label: '5/8 nest (62.5%)' },
      ],
    },
    {
      kind: 'Slider',
      id: 'bf-len',
      label: 'Path length L₁ = L₂',
      min: 350,
      max: 1500,
      step: 50,
      value: 900,
      unit: ' px',
    },
  ],
  frames: [
    {
      t: 0.12,
      caption: 'Two scout trails wander the same nest, and short paths have not crossed yet.',
    },
    {
      t: 0.5,
      caption:
        'The first crossing is one noisy sample, so the area estimate swings far from the truth.',
    },
    {
      t: 1,
      caption:
        'More crossings average out: the estimate closes on the true area, which no scout ever measured.',
    },
  ],
  height: (cssWidth) => (cssWidth < 560 ? 360 : 300),
  draw: drawBuffon,
  alt: { title: 'Bumblebee Garden — toy Buffon estimate', draw: drawAltBuffon },
}

export const figures03: ReadonlyArray<FigureSpec> = [phaseFigure, trajFigure, buffonFigure]

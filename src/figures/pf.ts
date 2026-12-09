/* Potential field against Wavefront, as a storyboard.

   frame.t is the descent progress: the gradient path grows into the U-trap
   and, on the last frame, the Wavefront detour appears. The field keeps the
   source's exact quadratic attraction and inverse-distance repulsion; both
   paths are computed from it on every draw, so the planner-mode radio and the
   two gain sliders genuinely reshape them. Chrome is hairline rule; the two
   paths and the marks are data; names are serif, numbers mono, and the note is
   muted serif. */

import {
  altBackground,
  chunkPath,
  makeProject,
  ramp,
  sceneText,
  titleBlock,
  toyDot,
  TOY,
  TOYHEAT,
} from './alt-kernel'
import { Plot, type PlaceEntry, type Projection } from './kernel'
import type { FigureCanvas, FigureParams, FigureSpec, FrameState } from './types'

const MUTED = '#787168'

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value))

type Point = Readonly<{ x: number; y: number }>
type Obstacle = Point & Readonly<{ r: number }>
type Scenario = Readonly<{ start: Point; goal: Point; obs: ReadonlyArray<Obstacle>; mode: string }>
type Field = Readonly<{ u: number; fx: number; fy: number; m: number }>
type Box = Readonly<{ left: number; top: number; width: number; height: number }>
type Node = readonly [number, number]

const stringParam = (params: FigureParams, key: string, fallback: string): string => {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
}

const numberParam = (params: FigureParams, key: string, fallback: number): number => {
  const value = params[key]
  return typeof value === 'number' ? value : fallback
}

/* The three workspace layouts behind the planner-mode radio. */
const scenario = (mode: string): Scenario => {
  const start: Point = { x: 0.64, y: 1.7 }
  const goal: Point = { x: 3.96, y: 1.7 }
  let obs: ReadonlyArray<Obstacle>
  if (mode === 'utrap') {
    obs = [
      { x: 2.55, y: 1.7, r: 0.22 },
      { x: 2.55, y: 1.32, r: 0.22 },
      { x: 2.55, y: 2.08, r: 0.22 },
      { x: 2.2, y: 1.12, r: 0.2 },
      { x: 2.2, y: 2.28, r: 0.2 },
      { x: 1.85, y: 1.12, r: 0.18 },
      { x: 1.85, y: 2.28, r: 0.18 },
    ]
  } else if (mode === 'twin') {
    obs = [
      { x: 2.3, y: 1.5, r: 0.28 },
      { x: 2.3, y: 1.9, r: 0.28 },
    ]
  } else {
    obs = [
      { x: 1.75, y: 1.3, r: 0.28 },
      { x: 2.55, y: 2.15, r: 0.3 },
      { x: 3.25, y: 1.35, r: 0.24 },
    ]
  }
  return { start, goal, obs, mode }
}

/* The source's field: a quadratic attractive bowl plus an inverse-distance
   repulsive barrier inside the influence radius of each obstacle. The source
   hardcodes k_r = 2.6 and rho = 0.58 m; the sliders declare 260 and 58, so
   their values carry those constants at 1/100 scale and the defaults
   reproduce the source exactly. `fx`/`fy` are the force, i.e. -grad U. */
const potential = (x: number, y: number, z: Scenario, kr: number, rho: number): Field => {
  let u = 0.5 * ((x - z.goal.x) ** 2 + (y - z.goal.y) ** 2)
  let fx = -(x - z.goal.x)
  let fy = -(y - z.goal.y)
  for (const o of z.obs) {
    const dx = x - o.x
    const dy = y - o.y
    const d = Math.max(0.04, Math.hypot(dx, dy) - o.r)
    if (d < rho) {
      const v = (kr * (1 / d - 1 / rho)) / (d * d)
      fx += (v * dx) / (d + o.r)
      fy += (v * dy) / (d + o.r)
      u += (kr / 2) * (1 / d - 1 / rho) ** 2
    }
  }
  return { u, fx, fy, m: Math.hypot(fx, fy) }
}

type Descent = Readonly<{
  path: ReadonlyArray<Node>
  force: number
  gap: number
  atGoal: boolean
}>

/* Gradient descent on U from the start: a unit step along -grad U with a
   fixed cap, backtracked until U actually falls. It stops when the force is
   below epsilon or when no step can lower U any more, which is exactly the
   local minimum the U-trap is about. Every accepted step is recorded. */
const descentPath = (z: Scenario, kr: number, rho: number): Descent => {
  const cap = 0.05
  const epsilon = 5e-3
  const maxSteps = 600
  let x = z.start.x
  let y = z.start.y
  let u = potential(x, y, z, kr, rho).u
  const path: Node[] = [[x, y]]
  for (let i = 0; i < maxSteps; i++) {
    const f = potential(x, y, z, kr, rho)
    if (f.m < epsilon) break
    let step = cap
    let nx = x
    let ny = y
    let nu = u
    let accepted = false
    for (let k = 0; k < 8; k++) {
      nx = x + (f.fx / f.m) * step
      ny = y + (f.fy / f.m) * step
      nu = potential(nx, ny, z, kr, rho).u
      if (nu < u - 1e-9) {
        accepted = true
        break
      }
      step *= 0.5
    }
    if (!accepted || step < 1e-3) break
    x = nx
    y = ny
    u = nu
    path.push([x, y])
  }
  const force = potential(x, y, z, kr, rho).m
  const gap = Math.hypot(z.goal.x - x, z.goal.y - y)
  return { path, force, gap, atGoal: gap < 0.15 }
}

/* Wavefront on the same 92 x 68 lattice the field is sampled on. */
const COLS = 92
const ROWS = 68
const CELL: Point = { x: 4.6 / (COLS - 1), y: 3.4 / (ROWS - 1) }
const CLEARANCE = 0.03
const NEIGHBOURS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
]

/* Cells whose centre is within an obstacle plus a clearance margin are
   blocked; everything else is free space the flood can enter. */
const occupancy = (z: Scenario): ReadonlyArray<boolean> => {
  const blocked: boolean[] = []
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++) {
      const x = i * CELL.x
      const y = j * CELL.y
      blocked.push(z.obs.some((o) => Math.hypot(x - o.x, y - o.y) <= o.r + CLEARANCE))
    }
  }
  return blocked
}

const cellIndex = (q: Point): number => {
  const i = Math.max(0, Math.min(COLS - 1, Math.round(q.x / CELL.x)))
  const j = Math.max(0, Math.min(ROWS - 1, Math.round(q.y / CELL.y)))
  return j * COLS + i
}

const cellCentre = (id: number): Node => {
  const i = id % COLS
  return [i * CELL.x, ((id - i) / COLS) * CELL.y]
}

/* True when the straight segment stays a margin clear of every obstacle. */
const clearSegment = (a: Node, b: Node, z: Scenario): boolean => {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  const n = Math.max(2, Math.ceil(len / 0.02))
  for (let k = 0; k <= n; k++) {
    const t = k / n
    const x = a[0] + (b[0] - a[0]) * t
    const y = a[1] + (b[1] - a[1]) * t
    for (const o of z.obs) {
      if (Math.hypot(x - o.x, y - o.y) < o.r + 0.02) return false
    }
  }
  return true
}

/* The lattice path is a staircase, so merge its collinear runs and pull it
   taut with line-of-sight shortcuts. Every shortcut is proven free first, so
   the drawn path never crosses an obstacle. */
const tauten = (points: ReadonlyArray<Node>, z: Scenario): ReadonlyArray<Node> => {
  const merged: Node[] = []
  for (const q of points) {
    const last = merged[merged.length - 1]
    const prev = merged[merged.length - 2]
    if (last && last[0] === q[0] && last[1] === q[1]) continue
    if (prev && last) {
      const cross = (last[0] - prev[0]) * (q[1] - prev[1]) - (last[1] - prev[1]) * (q[0] - prev[0])
      if (Math.abs(cross) < 1e-9) {
        merged[merged.length - 1] = q
        continue
      }
    }
    merged.push(q)
  }
  if (merged.length <= 2) return merged
  const out: Node[] = [merged[0] ?? [0, 0]]
  let anchor = 0
  while (anchor < merged.length - 1) {
    let next = anchor + 1
    for (let k = merged.length - 1; k > anchor + 1; k--) {
      if (clearSegment(merged[anchor] ?? out[0] ?? [0, 0], merged[k] ?? [0, 0], z)) {
        next = k
        break
      }
    }
    out.push(merged[next] ?? [0, 0])
    anchor = next
  }
  return out
}

/* BFS from the goal cell over free cells, then the shortest path back by
   walking down the distance field from the start cell. */
const wavefrontPath = (z: Scenario): ReadonlyArray<Node> => {
  const blocked = occupancy(z)
  const dist: number[] = new Array<number>(COLS * ROWS).fill(Number.POSITIVE_INFINITY)
  const goal = cellIndex(z.goal)
  const start = cellIndex(z.start)
  if (blocked[goal] || blocked[start]) return [[z.start.x, z.start.y], [z.goal.x, z.goal.y]]
  dist[goal] = 0
  const queue: number[] = [goal]
  for (let head = 0; head < queue.length; head++) {
    const id = queue[head] ?? goal
    const i = id % COLS
    const j = (id - i) / COLS
    for (const [di, dj] of NEIGHBOURS) {
      const ni = i + di
      const nj = j + dj
      if (ni < 0 || nj < 0 || ni >= COLS || nj >= ROWS) continue
      const nid = nj * COLS + ni
      if (blocked[nid] || dist[nid] !== Number.POSITIVE_INFINITY) continue
      dist[nid] = (dist[id] ?? 0) + 1
      queue.push(nid)
    }
  }
  if (dist[start] === Number.POSITIVE_INFINITY) return [[z.start.x, z.start.y], [z.goal.x, z.goal.y]]
  const walked: Node[] = [[z.start.x, z.start.y]]
  let id = start
  for (let guard = 0; id !== goal && guard < COLS * ROWS; guard++) {
    const i = id % COLS
    const j = (id - i) / COLS
    let best = Number.POSITIVE_INFINITY
    let next = -1
    for (const [di, dj] of NEIGHBOURS) {
      const ni = i + di
      const nj = j + dj
      if (ni < 0 || nj < 0 || ni >= COLS || nj >= ROWS) continue
      const nid = nj * COLS + ni
      const d = dist[nid] ?? Number.POSITIVE_INFINITY
      if (d < best) {
        best = d
        next = nid
      }
    }
    if (next < 0 || best >= (dist[id] ?? 0)) break
    walked.push(cellCentre(next))
    id = next
  }
  walked.push([z.goal.x, z.goal.y])
  return tauten(walked, z)
}

const measure = (
  g: FigureCanvas,
  text: string,
  weight: number,
  font: string,
  size = Plot.SIZE.tick,
): number => {
  const c = g.ctx
  c.save()
  c.font = `${weight} ${size}px ${font}`
  const width = c.measureText(text).width
  c.restore()
  return width
}

const fmt = (value: number, step: number): string => {
  if (Math.abs(value) < 1e-9) return '0'
  const digits =
    Math.abs(step) < 1 ? Math.min(3, -Math.floor(Math.log(Math.abs(step)) / Math.LN10)) : 0
  return value.toFixed(digits)
}

const axisBoxes = (
  g: FigureCanvas,
  p: Projection,
  x: readonly [number, number],
  y: readonly [number, number],
  xLabel: string,
  yLabel: string,
): ReadonlyArray<Box> => {
  const h = Plot.SIZE.tick * 1.25
  const hl = Plot.SIZE.label * 1.25
  const boxes: Box[] = []
  const xt = Plot.ticks(x[0], x[1], 4)
  const yt = Plot.ticks(y[0], y[1], 4)
  const xStep = xt.length > 1 ? Math.abs((xt[1] ?? 0) - (xt[0] ?? 0)) : 1
  const yStep = yt.length > 1 ? Math.abs((yt[1] ?? 0) - (yt[0] ?? 0)) : 1
  xt.forEach((value) => {
    const label = fmt(value, xStep)
    const width = measure(g, label, 500, Plot.FONT)
    boxes.push({ left: p.x(value) - width / 2, top: p.frame.bottom + 9, width, height: h })
  })
  yt.forEach((value) => {
    const label = fmt(value, yStep)
    const width = measure(g, label, 500, Plot.FONT)
    boxes.push({ left: p.frame.left - 7 - width, top: p.y(value) - h / 2, width, height: h })
  })
  const xw = measure(g, xLabel, 500, Plot.FONT, Plot.SIZE.label)
  boxes.push({ left: p.frame.right - xw, top: g.h - 2 - hl, width: xw, height: hl })
  const yw = measure(g, yLabel, 500, Plot.FONT, Plot.SIZE.label)
  boxes.push({ left: p.frame.left, top: 4, width: yw, height: hl })
  return boxes
}

const strip = (
  g: FigureCanvas,
  right: number,
  claim: string,
  readout: string,
): ReadonlyArray<Box> => {
  const size = Plot.SIZE.tick
  const h = size * 1.25
  const boxes: Box[] = []
  const claimWidth = measure(g, claim, 600, Plot.SERIF)
  Plot.text(g.ctx, claim, right, 14, {
    size,
    weight: 600,
    color: Plot.COLOR.ink,
    align: 'right',
    font: Plot.SERIF,
  })
  boxes.push({ left: right - claimWidth, top: 14 - h / 2, width: claimWidth, height: h })
  if (readout) {
    const width = measure(g, readout, 400, Plot.MONO)
    Plot.text(g.ctx, readout, right, 28, {
      size,
      weight: 400,
      color: Plot.COLOR.ink,
      align: 'right',
      font: Plot.MONO,
    })
    boxes.push({ left: right - width, top: 28 - h / 2, width, height: h })
  }
  return boxes
}

const NOTE_X = 18

const note = (g: FigureCanvas, text: string): Box => {
  const size = Plot.SIZE.tick
  const h = size * 1.25
  const width = measure(g, text, 300, Plot.SERIF)
  Plot.text(g.ctx, text, NOTE_X, g.h - 2, {
    size,
    weight: 300,
    color: MUTED,
    font: Plot.SERIF,
    baseline: 'bottom',
  })
  return { left: NOTE_X, top: g.h - 2 - h, width, height: h }
}

const polylineBoxes = (
  p: Projection,
  points: ReadonlyArray<Node>,
  margin: number,
): ReadonlyArray<Box> =>
  points.slice(0, -1).map((point, index) => {
    const next = points[index + 1] ?? point
    const xs = [p.x(point[0]), p.x(next[0])]
    const ys = [p.y(point[1]), p.y(next[1])]
    const left = Math.min(...xs) - margin
    const top = Math.min(...ys) - margin
    return {
      left,
      top,
      width: Math.max(...xs) - left + margin,
      height: Math.max(...ys) - top + margin,
    }
  })

/* Walk a polyline by arc length and return the prefix at `fraction`. */
const slicePolyline = (points: ReadonlyArray<Node>, fraction: number): ReadonlyArray<Node> => {
  const first = points[0]
  if (!first || points.length < 2) return points
  const lengths: number[] = []
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] ?? first
    const b = points[i] ?? first
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    lengths.push(len)
    total += len
  }
  const target = total * clamp01(fraction)
  let walked = 0
  const out: Node[] = [first]
  for (let i = 1; i < points.length; i++) {
    const len = lengths[i - 1] ?? 0
    const a = points[i - 1] ?? first
    const b = points[i] ?? first
    if (walked + len >= target) {
      const k = len > 0 ? (target - walked) / len : 0
      out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k])
      return out
    }
    walked += len
    out.push(b)
  }
  return out
}

/* The vertex of a path with the most room around it, so a label anchored
   there lands on open plate instead of on an obstacle or the other path. */
const openAnchor = (
  path: ReadonlyArray<Node>,
  others: ReadonlyArray<Node>,
  z: Scenario,
): Node => {
  let best = path[0] ?? [0, 0]
  let bestGap = Number.NEGATIVE_INFINITY
  for (const q of path) {
    let gap = Number.POSITIVE_INFINITY
    for (const o of z.obs) gap = Math.min(gap, Math.hypot(q[0] - o.x, q[1] - o.y) - o.r)
    for (const r of others) gap = Math.min(gap, Math.hypot(q[0] - r[0], q[1] - r[1]))
    if (gap > bestGap) {
      bestGap = gap
      best = q
    }
  }
  return best
}

const draw = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const C = Plot.COLOR
  const L = Plot.LINE
  const c = g.ctx
  const z = scenario(stringParam(params, 'plan-mode', 'utrap'))
  const kr = numberParam(params, 'pf-kr', 260) / 100
  const rho0 = numberParam(params, 'pf-rho', 58) / 100
  const p = Plot.axes(g, {
    box: { x: 52, y: 40, w: g.w - 70, h: g.h - 92 },
    x: [0, 4.6],
    y: [0, 3.4],
    xLabel: 'x [m]',
    yLabel: 'y [m]',
    xTicks: 4,
    yTicks: 4,
    grid: false,
  })
  const F = p.frame
  const t = clamp01(frame.t)
  const compact = Plot.compact(g)

  /* One sample of the field drives the tint and the contours. */
  const NX = 92
  const NY = 68
  const gx = (i: number): number => (4.6 * i) / (NX - 1)
  const gy = (j: number): number => (3.4 * j) / (NY - 1)
  const magnitude: number[] = []
  const energy: number[] = []
  let maxM = 0.001
  let maxU = 0
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      const f = potential(gx(i), gy(j), z, kr, rho0)
      magnitude.push(f.m)
      energy.push(f.u)
      maxM = Math.max(maxM, f.m)
      maxU = Math.max(maxU, f.u)
    }
  }
  const sample = (grid: ReadonlyArray<number>, i: number, j: number): number =>
    grid[j * NX + i] ?? 0

  for (let j = 0; j < NY - 1; j++) {
    for (let i = 0; i < NX - 1; i++) {
      const tint = sample(magnitude, i, j) / maxM
      c.fillStyle = Plot.tint(C.system, tint, 0.03 + 0.14 * tint)
      const x0 = p.x(gx(i))
      const x1 = p.x(gx(i + 1))
      const y0 = p.y(gy(j + 1))
      const y1 = p.y(gy(j))
      c.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1)
    }
  }

  Plot.contours(c, {
    nx: NX,
    ny: NY,
    x: gx,
    y: gy,
    value: (i, j) => sample(energy, i, j),
    levels: [0.5, 1.5, 3, 6].filter((v) => v < maxU),
    project: p,
    color: C.rule,
    width: L.hair,
  })

  /* Force arrows on a coarse sample; arrowheads built in screen space. */
  for (let yy = 0.25; yy < 3.2; yy += 0.35) {
    for (let xx = 0.25; xx < 4.4; xx += 0.35) {
      const f = potential(xx, yy, z, kr, rho0)
      const m = f.m
      if (m < 0.15) continue
      const sx = f.fx / m
      const sy = -f.fy / m
      const a = p.x(xx)
      const b = p.y(yy)
      const len = 7 + Math.min(4, m)
      const tx = a + sx * len
      const ty = b + sy * len
      c.save()
      c.strokeStyle = C.ink
      c.globalAlpha = 0.3
      c.lineWidth = L.hair
      c.beginPath()
      c.moveTo(a, b)
      c.lineTo(tx, ty)
      c.moveTo(tx, ty)
      c.lineTo(tx - sx * 3 + sy * 2.5, ty - sy * 3 - sx * 2.5)
      c.moveTo(tx, ty)
      c.lineTo(tx - sx * 3 - sy * 2.5, ty - sy * 3 + sx * 2.5)
      c.stroke()
      c.restore()
    }
  }

  const avoid: Box[] = [
    ...axisBoxes(g, p, [0, 4.6], [0, 3.4], 'x [m]', 'y [m]'),
  ]

  z.obs.forEach((o) => {
    c.fillStyle = C.ink
    c.beginPath()
    c.arc(p.x(o.x), p.y(o.y), o.r * p.k, 0, Math.PI * 2)
    c.fill()
    const rr = o.r * p.k + 3
    avoid.push({ left: p.x(o.x) - rr, top: p.y(o.y) - rr, width: rr * 2, height: rr * 2 })
  })

  if (z.mode === 'utrap') {
    c.save()
    c.strokeStyle = C.counter
    c.lineWidth = L.hair
    c.setLineDash([5, 4])
    c.beginPath()
    c.moveTo(p.x(1.55), p.y(1.12))
    c.lineTo(p.x(1.55), p.y(2.28))
    c.moveTo(p.x(1.55), p.y(1.12))
    c.lineTo(p.x(1.7), p.y(1.12))
    c.moveTo(p.x(1.55), p.y(2.28))
    c.lineTo(p.x(1.7), p.y(2.28))
    c.stroke()
    c.restore()
    avoid.push({
      left: p.x(1.55) - 3,
      top: p.y(2.28) - 3,
      width: 6,
      height: p.y(1.12) - p.y(2.28) + 6,
    })
    avoid.push({ left: p.x(1.55) - 3, top: p.y(1.12) - 3, width: p.x(1.7) - p.x(1.55) + 6, height: 6 })
    avoid.push({ left: p.x(1.55) - 3, top: p.y(2.28) - 3, width: p.x(1.7) - p.x(1.55) + 6, height: 6 })
  }

  const descent = descentPath(z, kr, rho0)
  const gradient = descent.path
  const path = (
    points: ReadonlyArray<Node>,
    color: string,
    dash?: ReadonlyArray<number>,
  ): void => {
    c.save()
    c.strokeStyle = color
    c.lineWidth = L.data
    c.setLineDash(dash ? [...dash] : [])
    c.beginPath()
    points.forEach((q, i) => {
      if (i) {
        c.lineTo(p.x(q[0]), p.y(q[1]))
      } else {
        c.moveTo(p.x(q[0]), p.y(q[1]))
      }
    })
    c.stroke()
    c.restore()
  }

  /* The descent completes at t = 0.85; the last stretch of the story is the
     Wavefront alternative, revealed along its own length. */
  const revealed = t >= 0.85
  const grown = slicePolyline(gradient, 0.12 + 0.88 * Math.min(1, t / 0.85))
  const tip = grown[grown.length - 1] ?? [z.start.x, z.start.y]
  const flooding = t > 0.85
  const wave = flooding ? wavefrontPath(z) : []
  const waveShown = flooding ? slicePolyline(wave, (t - 0.85) / 0.15) : []

  if (waveShown.length > 1) {
    path(waveShown, C.reference, [6, 4])
    avoid.push(...polylineBoxes(p, waveShown, 4))
  }
  path(grown, C.system)
  avoid.push(...polylineBoxes(p, grown, 4))

  c.fillStyle = C.system
  c.beginPath()
  c.arc(p.x(z.start.x), p.y(z.start.y), 4, 0, Math.PI * 2)
  c.fill()
  avoid.push({ left: p.x(z.start.x) - 6, top: p.y(z.start.y) - 6, width: 12, height: 12 })

  c.strokeStyle = C.reference
  c.lineWidth = L.data * 0.8
  c.beginPath()
  c.arc(p.x(z.goal.x), p.y(z.goal.y), 5, 0, Math.PI * 2)
  c.stroke()
  avoid.push({ left: p.x(z.goal.x) - 8, top: p.y(z.goal.y) - 8, width: 16, height: 16 })

  if (revealed) {
    c.fillStyle = descent.atGoal ? C.reference : C.counter
    c.beginPath()
    c.arc(p.x(tip[0]), p.y(tip[1]), 3.5, 0, Math.PI * 2)
    c.fill()
    avoid.push({ left: p.x(tip[0]) - 6, top: p.y(tip[1]) - 6, width: 12, height: 12 })
  }

  const claim = descent.atGoal
    ? 'the field reaches the goal'
    : z.mode === 'utrap'
      ? 'the trap holds F = 0'
      : 'F = 0 in a pocket'
  avoid.push(
    ...strip(
      g,
      F.right,
      claim,
      compact ? `${descent.gap.toFixed(1)} m short` : `descent ${descent.gap.toFixed(1)} m short`,
    ),
  )
  if (!compact) {
    avoid.push(
      note(
        g,
        descent.atGoal
          ? 'the field threads the obstacles'
          : z.mode === 'utrap'
            ? 'the U arms cancel the attraction'
            : 'the field settles in a pocket',
      ),
    )
  }

  const entries: PlaceEntry[] = []
  if (waveShown.length > 1) {
    entries.push({
      text: 'Wavefront',
      at: openAnchor(waveShown, grown, z),
      color: C.ink,
      size: Plot.SIZE.tick,
      prefer: 'below',
      font: Plot.SERIF,
    })
  }
  entries.push({
    text: 'Goal',
    at: [z.goal.x, z.goal.y],
    color: C.ink,
    size: Plot.SIZE.tick,
    prefer: 'right',
    font: Plot.SERIF,
  })
  if (!compact) {
    entries.push({
      text: 'Start',
      at: [z.start.x, z.start.y],
      color: C.ink,
      size: Plot.SIZE.tick,
      prefer: 'below',
      font: Plot.SERIF,
    })
    if (z.mode === 'utrap' && !flooding) {
      entries.push({
        text: 'U-trap mouth',
        at: [1.55, 2.28],
        color: C.ink,
        size: Plot.SIZE.tick,
        prefer: 'left',
        font: Plot.SERIF,
      })
    }
  }
  Plot.place(g, { project: p, frame: F, avoid, entries })

  Plot.describe(
    g.canvas,
    'A symmetric U-trap freezes the potential-field gradient at a local minimum, while Wavefront finds the detour.',
    'Continuous tinted potential magnitude, contour lines, force arrows, obstacle trap, and two paths are shown on metric axes.',
  )
}

/* Toy-box alternative: layered candy hills. The same potential shades the
   hills, the descent is a chunky orange trail that stalls in the valley,
   and the Wavefront flood is a sky-blue slide route around the gumdrops. */
const drawAltPf = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const c = g.ctx
  const z = scenario(stringParam(params, 'plan-mode', 'utrap'))
  const kr = numberParam(params, 'pf-kr', 260) / 100
  const rho0 = numberParam(params, 'pf-rho', 58) / 100
  const t = clamp01(frame.t)

  altBackground(g, '#e0f2fe', '#fef3c7', {
    seed: 5,
    speckles: 40,
    speckleColor: '#f59e0b',
    maxR: 2,
  })
  titleBlock(g, 'Potential field vs wavefront search', 'Candy Hills Escape', {
    accent: TOY.violet,
  })

  const box = { x: 22, y: 80, w: g.w - 44, h: Math.max(140, g.h - 116) }
  const p = makeProject(box, [0, 4.6], [0, 3.4])

  /* Layered paper-cut hills from the true potential, coarse-sampled. */
  const NX = 92
  const NY = 68
  let maxU = 0.001
  const grid: number[] = []
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      const u = potential((4.6 * i) / (NX - 1), (3.4 * j) / (NY - 1), z, kr, rho0).u
      grid.push(u)
      maxU = Math.max(maxU, u)
    }
  }
  const cw = box.w / NX
  const ch = box.h / NY
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      const u = grid[j * NX + i] ?? 0
      const level = Math.min(1, u / Math.max(3, maxU * 0.55))
      c.fillStyle = ramp(TOYHEAT, level)
      c.globalAlpha = 0.35 + level * 0.55
      c.fillRect(box.x + i * cw, box.y + (NY - 1 - j) * ch, cw + 1, ch + 1)
    }
  }
  c.globalAlpha = 1

  const descent = descentPath(z, kr, rho0)
  const flooding = t > 0.85
  const grown = slicePolyline(descent.path, 0.12 + 0.88 * Math.min(1, t / 0.85))
  const tip = grown[grown.length - 1] ?? [z.start.x, z.start.y]
  if (flooding) {
    const wave = slicePolyline(wavefrontPath(z), Math.min(1, (t - 0.85) / 0.15))
    chunkPath(
      g,
      wave.map((q) => [p.x(q[0]), p.y(q[1])] as const),
      TOY.sky,
      6,
    )
  }
  chunkPath(
    g,
    grown.map((q) => [p.x(q[0]), p.y(q[1])] as const),
    TOY.orange,
    5,
    { alpha: flooding ? 0.45 : 1 },
  )

  /* Gumdrops, goal bullseye, start flag. */
  z.obs.forEach((o) => {
    toyDot(g, p.x(o.x), p.y(o.y), Math.max(7, o.r * p.k), TOY.violet)
  })
  const gx = p.x(z.goal.x)
  const gy = p.y(z.goal.y)
  toyDot(g, gx, gy, 13, '#ffffff', { ring: TOY.coral })
  toyDot(g, gx, gy, 7, TOY.coral, { ring: TOY.coral })
  toyDot(g, gx, gy, 2.6, '#ffffff', { ring: TOY.coral })
  sceneText(g, 'goal', gx, gy - 18, { size: 13, weight: 700, align: 'center', color: TOY.coral })
  toyDot(g, p.x(z.start.x), p.y(z.start.y), 7, TOY.green)
  sceneText(g, 'start', p.x(z.start.x), p.y(z.start.y) - 12, {
    size: 12,
    weight: 700,
    align: 'center',
    color: '#15803d',
  })

  if (t >= 0.85 && !descent.atGoal) {
    const tx = p.x(tip[0])
    const ty = p.y(tip[1])
    c.save()
    c.strokeStyle = TOY.coral
    c.lineWidth = 4
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(tx - 7, ty - 7)
    c.lineTo(tx + 7, ty + 7)
    c.moveTo(tx + 7, ty - 7)
    c.lineTo(tx - 7, ty + 7)
    c.stroke()
    c.restore()
    sceneText(g, 'stuck! F = 0', Math.min(g.w - 110, tx + 12), ty + 4, {
      size: 13,
      weight: 700,
      color: TOY.coral,
    })
  }
  sceneText(
    g,
    flooding
      ? 'The blue slide floods around the hills to the goal.'
      : 'Rolling downhill (−∇U), the orange trail stalls in the valley.',
    22,
    g.h - 10,
    { size: 12, weight: 600, color: '#475569' },
  )
}

export const pfFigure: FigureSpec = {
  id: 'canvas-pf',
  title: 'A U-trap freezes potential-field descent while Wavefront escapes',
  summary:
    'A symmetric U-trap freezes the potential-field gradient at a local minimum, while Wavefront finds the detour.',
  controls: [
    {
      kind: 'Radio',
      name: 'plan-mode',
      label: 'Planner mode',
      options: [
        { value: 'utrap', label: 'U-trap' },
        { value: 'twin', label: 'Twin obstacles' },
        { value: 'slalom', label: 'Slalom' },
      ],
    },
    {
      kind: 'Slider',
      id: 'pf-kr',
      label: 'Repulsive gain k_r',
      min: 40,
      max: 500,
      step: 20,
      value: 260,
      unit: '',
    },
    {
      kind: 'Slider',
      id: 'pf-rho',
      label: 'Influence \u03c1_0',
      min: 28,
      max: 95,
      step: 3,
      value: 58,
      unit: ' px',
    },
  ],
  frames: [
    {
      caption:
        'The goal pulls from the right while the obstacles push back from the left.',
      t: 0.1,
    },
    {
      caption: 'Following \u2212\u2207U, the descent runs into the mouth of the trap.',
      t: 0.45,
    },
    {
      caption: 'Where the pull and the push cancel, F = 0 and the descent stops short.',
      t: 0.85,
    },
    {
      caption: 'Wavefront floods the free space instead and reaches the goal around the obstacles.',
      t: 1,
    },
  ],
  height: (cssWidth) => (cssWidth < 560 ? 340 : Math.min(440, Math.max(300, cssWidth * 0.5))),
  draw,
  alt: { title: 'Candy Hills Escape — layered toy terrain', draw: drawAltPf },
}

/* The planning core is pure and exported so numeric checks can drive it. */
export { scenario, potential, descentPath, wavefrontPath }

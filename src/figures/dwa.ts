/* Dynamic Window Approach as a storyboard.

   frame.t is a reveal of the planner's own reasoning: the reachable window
   first, then the objective surface ranked over it, then the admissible set
   the brakes allow, then the chosen arc. Every (v, omega) is scored by
   forward-simulating its circular arc against the obstacle set, so the window,
   the admissible set and J all come from the robot's own motion limits. Chrome
   is hairline rule; the chosen mark is data; names are serif, numbers mono,
   and the note is muted serif. */

import {
  altBackground,
  chunkPath,
  makeProject,
  ramp,
  rr,
  sceneText,
  titleBlock,
  toyDot,
  toyPanel,
  TOY,
  TOYHEAT,
} from './alt-kernel'
import { Plot, type Projection } from './kernel'
import type { FigureCanvas, FigureParams, FigureSpec, FrameState } from './types'

const MUTED = '#787168'

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value))

const numberParam = (params: FigureParams, key: string, fallback: number): number => {
  const value = params[key]
  return typeof value === 'number' ? value : fallback
}

type Point = Readonly<{ x: number; y: number }>
type Pose = Point & Readonly<{ th: number }>
type Obstacle = Point & Readonly<{ r: number }>
type Box = Readonly<{ left: number; top: number; width: number; height: number }>

/* The world the rollouts run in, sized to the plate: a robot at the left edge
   of a corridor, a goal behind an off-centre gate. Only the velocity-space
   projection is drawn large; the world appears in the small inset. */
const WORLD = {
  start: { x: 0.55, y: 1.85, th: 0 },
  goal: { x: 2.75, y: 1.6 },
  obs: [
    { x: 1.5, y: 1.3, r: 0.26 },
    { x: 1.55, y: 2.45, r: 0.26 },
    { x: 2.1, y: 1.85, r: 0.22 },
    { x: 1.05, y: 2.3, r: 0.26 },
  ] as ReadonlyArray<Obstacle>,
  robot: 0.14,
}

/* Motion limits of the platform. */
const VMAX = 0.9
const WMAX = 0.9
const ACC_V = 0.8
const ACC_W = 1.6
const DT = 0.25
const V0 = 0.5
const W0 = 0
const HORIZON = 1.2
const SIM_STEP = 0.05
/* Width reserved for the world column beside the velocity plate. */
const WORLD_RESERVE = 182

/* Objective weights, in the source's proportion: heading 0.42, then the
   clearance slider takes w_3 and speed takes the rest of 0.58. */
const W_HEADING = 0.42
const W_SPEED = 0.58
const CLEAR_MAX = 0.35

type Window = Readonly<{ v: readonly [number, number]; w: readonly [number, number] }>

/* The reachable set this step: one acceleration step around the current
   velocity, clipped to the platform limits. */
const dynamicWindow = (): Window => {
  const vLo = Math.max(0, V0 - ACC_V * DT)
  const vHi = Math.min(VMAX, V0 + ACC_V * DT)
  const wLo = Math.max(-WMAX, W0 - ACC_W * DT)
  const wHi = Math.min(WMAX, W0 + ACC_W * DT)
  return { v: [vLo, vHi], w: [wLo, wHi] }
}

/* Pose after `time` seconds on the arc of speed v and turn rate w. */
const poseAt = (v: number, w: number, time: number): Pose => {
  const s = WORLD.start
  if (Math.abs(w) < 1e-6) {
    return { x: s.x + v * Math.cos(s.th) * time, y: s.y + v * Math.sin(s.th) * time, th: s.th }
  }
  const radius = v / w
  const th = s.th + w * time
  return {
    x: s.x + radius * (Math.sin(th) - Math.sin(s.th)),
    y: s.y - radius * (Math.cos(th) - Math.cos(s.th)),
    th,
  }
}

type Roll = Readonly<{
  v: number
  w: number
  /* Arc length to the first collision, Infinity when the horizon is clear. */
  hit: number
  /* Closest obstacle surface along the arc, minus the robot radius. */
  clearance: number
  /* Arc length at which that closest approach happens. */
  near: number
  /* Alignment of the end heading with the goal, in [0, 1]. */
  heading: number
  /* True when the arc stays clear and the robot can brake to a stop before
     the closest approach. */
  admissible: boolean
}>

/* Forward-simulate one arc: min clearance, first contact, end heading, and
   the brake test v^2 / (2a) against the distance left to the closest approach
   (arc length there plus the gap that remains). A pair is admissible only
   when the arc itself stays clear and the brakes can stop it; the horizon is
   longer than every braking time here, so contact inside it is enough. */
const rollout = (v: number, w: number): Roll => {
  let hit = Number.POSITIVE_INFINITY
  let clearance = Number.POSITIVE_INFINITY
  let near = 0
  const steps = Math.ceil(HORIZON / SIM_STEP)
  for (let k = 1; k <= steps; k++) {
    const time = k * SIM_STEP
    const pose = poseAt(v, w, time)
    for (const o of WORLD.obs) {
      const gap = Math.hypot(pose.x - o.x, pose.y - o.y) - o.r - WORLD.robot
      if (gap < clearance) {
        clearance = gap
        near = v * time
      }
      if (gap <= 0 && hit === Number.POSITIVE_INFINITY) hit = v * time
    }
  }
  const end = poseAt(v, w, HORIZON)
  const toGoal = Math.atan2(WORLD.goal.y - end.y, WORLD.goal.x - end.x)
  const heading = Math.max(0, Math.cos(end.th - toGoal))
  const braking = (v * v) / (2 * ACC_V)
  const reach = near + Math.max(0, clearance)
  return {
    v,
    w,
    hit,
    clearance,
    near,
    heading,
    admissible: hit === Number.POSITIVE_INFINITY && braking <= reach,
  }
}

/* J = 0.42 h + w_3 s + (0.58 - w_3) d, the source's shape with the analytic
   cone replaced by the rollouts' own clearance and speed. */
const score = (roll: Roll, w3: number): number =>
  W_HEADING * roll.heading +
  w3 * clamp01(roll.clearance / CLEAR_MAX) +
  (W_SPEED - w3) * (roll.v / VMAX)

type Candidate = Roll & Readonly<{ j: number }>

/* The slider's own step. Snapping to it keeps a dragged value from carrying
   binary debris (0.24000000000000002) into the objective. */
const W3_STEP = 0.05

/* Two commands within a hundredth of J are a tie to the eye: prefer the
   straighter arc, then the faster one, so an exact tie is still deterministic. */
const prefers = (a: Candidate, b: Candidate): boolean => {
  if (a.j !== b.j) return a.j > b.j
  if (Math.abs(a.w) !== Math.abs(b.w)) return Math.abs(a.w) < Math.abs(b.w)
  return a.v > b.v
}

/* A pick only moves when another arc is clearly better. Without this hold, a
   slider parked on a near-tie flips the chosen arc on every redraw. The hold
   is scoped to a nearby slider value so it never survives a big jump. */
const HOLD = 0.01
let heldPick: Readonly<{ v: number; w: number; w3: number }> | null = null

/* Infeasible pairs keep a J below every feasible one, so the argmax of the
   sampled set is always a command the robot can actually execute. */
const INFEASIBLE = -1

const NW = 11
const NV = 9

/* The sampled set: an 11 x 9 lattice over the dynamic window, each node
   rolled out and scored. */
const sampleWindow = (w3: number): ReadonlyArray<Candidate> => {
  const win = dynamicWindow()
  const out: Candidate[] = []
  for (let j = 0; j < NV; j++) {
    for (let i = 0; i < NW; i++) {
      const v = win.v[0] + ((win.v[1] - win.v[0]) * j) / (NV - 1)
      const w = win.w[0] + ((win.w[1] - win.w[0]) * i) / (NW - 1)
      const roll = rollout(v, w)
      out.push({ ...roll, j: roll.admissible ? score(roll, w3) : INFEASIBLE })
    }
  }
  return out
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

const draw = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const C = Plot.COLOR
  const L = Plot.LINE
  const c = g.ctx
  const t = clamp01(frame.t)
  const compact = Plot.compact(g)
  /* The world gets its own column on desktop, outside the velocity frame,
     so it never covers the surface or the labels. */
  const worldPanel = !compact
  /* On a phone plate the world becomes a bottom strip under the velocity
     plot instead of a side column: the plot box gives up 104px of height
     so the strip never overlays the surface or its labels. */
  const stripReserve = compact ? 104 : 0
  const p = Plot.axes(g, {
    box: { x: 52, y: 40, w: g.w - 70 - (worldPanel ? WORLD_RESERVE : 0), h: g.h - 92 - stripReserve },
    x: [-0.9, 0.9],
    y: [0, 0.9],
    xLabel: '\u03c9 [rad/s]',
    yLabel: 'v [m/s]',
    xTicks: 4,
    yTicks: 4,
    grid: false,
  })
  const F = p.frame

  const w3 = Math.round(numberParam(params, 'dwa-w3', 0.45) / W3_STEP) * W3_STEP
  const win = dynamicWindow()
  const candidates = sampleWindow(w3)
  const omega = (i: number): number => win.w[0] + ((win.w[1] - win.w[0]) * i) / (NW - 1)
  const speed = (j: number): number => win.v[0] + ((win.v[1] - win.v[0]) * j) / (NV - 1)
  const cell = (i: number, j: number): Candidate | undefined => candidates[j * NW + i]

  let minJ = Number.POSITIVE_INFINITY
  let maxJ = Number.NEGATIVE_INFINITY
  let safe = 0
  let best: Candidate | undefined
  for (const q of candidates) {
    if (q.admissible) {
      minJ = Math.min(minJ, q.j)
      maxJ = Math.max(maxJ, q.j)
      safe += 1
      if (!best || prefers(q, best)) best = q
    }
  }
  let chosen = best ?? candidates[0]
  if (chosen && heldPick && Math.abs(heldPick.w3 - w3) <= 0.25) {
    const held = candidates.find(
      (q) => q.admissible && q.v === heldPick?.v && q.w === heldPick?.w,
    )
    if (held && chosen.j - held.j < HOLD) chosen = held
  }
  if (chosen && chosen.admissible) heldPick = { v: chosen.v, w: chosen.w, w3 }
  const lo = Number.isFinite(minJ) ? minJ : 0
  const hi = Number.isFinite(maxJ) && maxJ > lo ? maxJ : lo + 1

  const windowBox = {
    left: p.x(win.w[0]),
    top: p.y(win.v[1]),
    width: p.x(win.w[1]) - p.x(win.w[0]),
    height: p.y(win.v[0]) - p.y(win.v[1]),
  }

  /* Layer one is always on the plate: the dynamic window itself, with the
     sampled commands it contains, so the box is never an empty frame. */
  c.save()
  c.strokeStyle = C.rule
  c.lineWidth = L.hair
  c.setLineDash([5, 4])
  c.strokeRect(windowBox.left, windowBox.top, windowBox.width, windowBox.height)
  c.restore()
  c.fillStyle = C.rule
  for (const q of candidates) {
    c.beginPath()
    c.arc(p.x(q.w), p.y(q.v), 1.1, 0, Math.PI * 2)
    c.fill()
  }

  /* Layer two from a third of the way: the objective surface it ranks. */
  const showSurface = t >= 0.3
  const showContours = t >= 0.45
  const showAdmissible = t >= 0.5
  if (showSurface) {
    for (let j = 0; j < NV - 1; j++) {
      for (let i = 0; i < NW - 1; i++) {
        const corners = [cell(i, j), cell(i + 1, j), cell(i, j + 1), cell(i + 1, j + 1)]
        const sum = corners.reduce((acc, q) => acc + (q ? q.j : 0), 0)
        const level = clamp01((sum / 4 - lo) / (hi - lo))
        c.fillStyle = Plot.tint(C.system, level, 0.06 + 0.34 * level)
        const x0 = p.x(omega(i))
        const x1 = p.x(omega(i + 1))
        const y0 = p.y(speed(j + 1))
        const y1 = p.y(speed(j))
        c.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1)
      }
    }
  }

  if (showContours) {
    Plot.contours(c, {
      nx: NW,
      ny: NV,
      x: omega,
      y: speed,
      value: (i, j) => cell(i, j)?.j ?? 0,
      levels: [0.25, 0.5, 0.75].map((q) => lo + (hi - lo) * q),
      project: p,
      color: C.rule,
      width: L.hair,
    })
  }

  /* Layer three: the candidates the brakes admit, and the ones they prune. */
  if (showAdmissible) {
    candidates.forEach((q) => {
      if (q.admissible) {
        c.beginPath()
        c.arc(p.x(q.w), p.y(q.v), 2.6, 0, 2 * Math.PI)
        c.strokeStyle = C.reference
        c.globalAlpha = 0.9
        c.lineWidth = L.hair
        c.stroke()
        c.globalAlpha = 1
      } else if (!compact) {
        const x = p.x(q.w)
        const y = p.y(q.v)
        c.strokeStyle = C.counter
        c.globalAlpha = 0.6
        c.lineWidth = L.hair
        c.beginPath()
        c.moveTo(x - 1.7, y - 1.7)
        c.lineTo(x + 1.7, y + 1.7)
        c.moveTo(x + 1.7, y - 1.7)
        c.lineTo(x - 1.7, y + 1.7)
        c.stroke()
        c.globalAlpha = 1
      }
    })
  }

  /* Layer four: the decision itself, and the arc it commits to. */
  const showPick = t >= 0.85
  if (showPick && chosen) {
    c.beginPath()
    c.arc(p.x(chosen.w), p.y(chosen.v), 5.5, 0, 2 * Math.PI)
    c.fillStyle = C.paper
    c.fill()
    c.beginPath()
    c.arc(p.x(chosen.w), p.y(chosen.v), 4.5, 0, 2 * Math.PI)
    c.fillStyle = C.system
    c.fill()
  }

  const avoid: Box[] = [
    ...axisBoxes(g, p, [-0.9, 0.9], [0, 0.9], '\u03c9 [rad/s]', 'v [m/s]'),
    windowBox,
  ]
  if (showPick && chosen) {
    avoid.push({ left: p.x(chosen.w) - 7, top: p.y(chosen.v) - 7, width: 14, height: 14 })
  }

  /* The world gets its own column: the chosen arc back in the room it was
     rolled in, never over the velocity surface. */
  if (worldPanel || compact) {
    const box = worldPanel
      ? { x: F.right + 18, y: F.top + 2, w: 158, h: 116 }
      : { x: 18, y: F.bottom + 30, w: g.w - 36, h: g.h - 24 - (F.bottom + 30) }
    const captionH = compact ? 14 : 16
    const fit = Plot.fit(g, {
      box: {
        x: box.x,
        y: box.y + captionH,
        w: box.w,
        h: box.h - captionH - (compact ? 20 : 0),
      },
      x: [0.2, 3.05],
      y: [0.85, 2.75],
    })
    Plot.text(c, 'the world', box.x, box.y + captionH / 2 + 1, {
      size: Plot.SIZE.tick,
      weight: 300,
      color: MUTED,
      font: Plot.SERIF,
    })
    const arc = (v: number, w: number, color: string, width: number, alpha: number): void => {
      c.save()
      c.strokeStyle = color
      c.lineWidth = width
      c.globalAlpha = alpha
      c.beginPath()
      for (let k = 0; k <= 24; k++) {
        const pose = poseAt(v, w, (HORIZON * k) / 24)
        if (k === 0) {
          c.moveTo(fit.x(pose.x), fit.y(pose.y))
        } else {
          c.lineTo(fit.x(pose.x), fit.y(pose.y))
        }
      }
      c.stroke()
      c.restore()
    }
    if (showAdmissible && chosen) {
      candidates.forEach((q, index) => {
        if (index % 14 === 0 && q.admissible) {
          arc(q.v, q.w, C.reference, 1, 0.45)
        }
      })
    }
    if (showPick && chosen) {
      arc(chosen.v, chosen.w, C.system, L.data, 1)
      /* The heading the arc commits to, so the end reads as a direction and
         not just a stopped line. */
      const tip = poseAt(chosen.v, chosen.w, HORIZON)
      const back = poseAt(chosen.v, chosen.w, HORIZON - 0.08)
      const angle = Math.atan2(fit.y(tip.y) - fit.y(back.y), fit.x(tip.x) - fit.x(back.x))
      const hx = fit.x(tip.x)
      const hy = fit.y(tip.y)
      const head = 6
      c.beginPath()
      c.moveTo(hx, hy)
      c.lineTo(hx - head * Math.cos(angle - 0.5), hy - head * Math.sin(angle - 0.5))
      c.lineTo(hx - head * Math.cos(angle + 0.5), hy - head * Math.sin(angle + 0.5))
      c.closePath()
      c.fillStyle = C.system
      c.fill()
    }
    WORLD.obs.forEach((o) => {
      c.fillStyle = C.ink
      c.beginPath()
      c.arc(fit.x(o.x), fit.y(o.y), o.r * fit.k, 0, Math.PI * 2)
      c.fill()
    })
    c.strokeStyle = C.reference
    c.lineWidth = L.hair
    c.beginPath()
    c.arc(fit.x(WORLD.goal.x), fit.y(WORLD.goal.y), 4.5, 0, Math.PI * 2)
    c.stroke()
    c.fillStyle = C.reference
    c.beginPath()
    c.arc(fit.x(WORLD.goal.x), fit.y(WORLD.goal.y), 1.5, 0, Math.PI * 2)
    c.fill()
    Plot.text(c, 'goal', fit.x(WORLD.goal.x) + 8, fit.y(WORLD.goal.y) - 5, {
      size: Plot.SIZE.tick,
      weight: 300,
      color: MUTED,
      align: 'left',
      baseline: 'bottom',
      font: Plot.SERIF,
    })
    c.save()
    c.translate(fit.x(WORLD.start.x), fit.y(WORLD.start.y))
    c.rotate(-WORLD.start.th)
    c.beginPath()
    c.moveTo(4.5, 0)
    c.lineTo(-3.5, -3)
    c.lineTo(-3.5, 3)
    c.closePath()
    c.fillStyle = C.system
    c.fill()
    c.restore()
  }

  let claim: string
  let readout: string
  if (showPick && chosen) {
    claim = 'the chosen arc'
    readout = compact
      ? `v = ${chosen.v.toFixed(2)} \u00b7 \u03c9 = ${chosen.w.toFixed(2)}`
      : `v = ${chosen.v.toFixed(2)} m/s \u00b7 \u03c9 = ${chosen.w.toFixed(2)} rad/s`
  } else if (showAdmissible) {
    claim = 'braking prunes the window'
    readout = compact ? `${safe} admissible` : `${safe} of ${candidates.length} arcs admissible`
  } else if (showSurface) {
    claim = 'J ranks every pair'
    readout = `w\u2083 = ${w3.toFixed(2)}`
  } else {
    claim = 'the window bounds the wheels'
    readout = `v\u2080 = ${V0.toFixed(2)} \u00b7 \u03c9\u2080 = ${W0.toFixed(2)}`
  }
  avoid.push(...strip(g, F.right, claim, readout))
  if (!compact) {
    avoid.push(note(g, 'the ridge is clearance; up is speed'))
  }

  const entries = compact
    ? []
    : [
        {
          text: showAdmissible ? 'admissible window' : 'dynamic window',
          at: [win.w[0], win.v[0]] as const,
          color: C.ink,
          size: Plot.SIZE.tick,
          prefer: 'below' as const,
          font: Plot.SERIF,
        },
      ]
  Plot.place(g, { project: p, frame: F, avoid, entries })

  Plot.describe(
    g.canvas,
    `Dynamic Window Approach selects v ${chosen ? chosen.v.toFixed(2) : '0'} metres per second and \u03c9 ${chosen ? chosen.w.toFixed(2) : '0'} radians per second by maximizing J(v, \u03c9).`,
    'Continuous objective surface with labelled contours, admissible window, sampled candidates, and selected velocity.',
  )
}

/* Toy-box alternative: a toy city. The world panel becomes pastel city
   blocks with a chunky toy car; every candidate arc is a crayon trail, the
   brakes-crossed ones faint coral dashes; the velocity window is a toy
   calculator whose tiles heat up with J. Same rollouts, same argmax. */
const drawAltDwa = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const c = g.ctx
  const t = clamp01(frame.t)
  const w3 = Math.round(numberParam(params, 'dwa-w3', 0.45) / W3_STEP) * W3_STEP
  const candidates = sampleWindow(w3)
  let best: Candidate | undefined
  let lo = Infinity
  let hi = -Infinity
  candidates.forEach((q) => {
    if (!q.admissible) return
    lo = Math.min(lo, q.j)
    hi = Math.max(hi, q.j)
    if (!best || prefers(q, best)) best = q
  })
  const chosen = best ?? candidates[0]
  const norm = (q: Candidate): number =>
    q.admissible && Number.isFinite(lo) && hi > lo ? clamp01((q.j - lo) / (hi - lo)) : 0

  altBackground(g, '#dbeafe', '#fef9c3', {
    seed: 9,
    speckles: 36,
    speckleColor: '#0ea5e9',
    maxR: 2,
  })
  titleBlock(g, 'Dynamic window · chasing the best arc', 'Toy City Drive', {
    accent: TOY.coral,
  })

  const wide = g.w >= 560
  const worldBox = wide
    ? { x: 22, y: 82, w: Math.floor((g.w - 56) * 0.54), h: g.h - 104 }
    : { x: 22, y: 82, w: g.w - 44, h: Math.max(120, Math.floor((g.h - 104) * 0.52)) }
  const calcBox = wide
    ? {
        x: 22 + worldBox.w + 14,
        y: 82,
        w: g.w - 44 - worldBox.w - 14,
        h: g.h - 104,
      }
    : {
        x: 22,
        y: 82 + worldBox.h + 12,
        w: g.w - 44,
        h: g.h - 104 - worldBox.h - 12,
      }

  /* City panel: roads, blocks, goal target, crayon arcs, toy car. */
  toyPanel(g, worldBox.x, worldBox.y, worldBox.w, worldBox.h, '#ffffff', 14)
  const p = makeProject(worldBox, [0.2, 3.05], [0.85, 2.75])
  const road = (x0: number, y0: number, x1: number, y1: number): void => {
    chunkPath(
      g,
      [
        [p.x(x0), p.y(y0)],
        [p.x(x1), p.y(y1)],
      ],
      '#e2e8f0',
      13,
      { halo: false },
    )
  }
  road(0.2, 1.85, 3.05, 1.85)
  road(1.55, 0.85, 1.55, 2.75)
  const arcPts = (v: number, w: number): Array<readonly [number, number]> => {
    const pts: Array<readonly [number, number]> = []
    for (let k = 0; k <= 20; k++) {
      const pose = poseAt(v, w, (HORIZON * k) / 20)
      pts.push([p.x(pose.x), p.y(pose.y)])
    }
    return pts
  }
  if (t >= 0.5 && chosen) {
    candidates.forEach((q, i) => {
      if (!q.admissible) {
        if (i % 12 === 0)
          chunkPath(g, arcPts(q.v, q.w), TOY.coral, 2, { alpha: 0.3, dash: [5, 5] })
        return
      }
      if (q === chosen) return
      chunkPath(g, arcPts(q.v, q.w), TOY.teal, 2.5, {
        alpha: 0.25 + norm(q) * 0.5,
      })
    })
    /* The chosen arc goes on last so the fan never buries it. */
    if (t >= 0.85 && chosen) {
      chunkPath(g, arcPts(chosen.v, chosen.w), TOY.coral, 6)
    }
  }
  WORLD.obs.forEach((o) => {
    const r = Math.max(8, o.r * p.k)
    rr(g, p.x(o.x) - r, p.y(o.y) - r, r * 2, r * 2, 7)
    c.fillStyle = TOY.violet
    c.fill()
    c.strokeStyle = TOY.ink
    c.lineWidth = 2.5
    c.stroke()
    c.fillStyle = '#ffffff'
    ;[-0.35, 0.35].forEach((fx) => {
      ;[-0.35, 0.35].forEach((fy) => {
        c.beginPath()
        c.arc(p.x(o.x) + fx * r, p.y(o.y) + fy * r, Math.max(1.6, r * 0.16), 0, Math.PI * 2)
        c.fill()
      })
    })
  })
  toyDot(g, p.x(WORLD.goal.x), p.y(WORLD.goal.y), 10, '#ffffff', { ring: TOY.coral })
  toyDot(g, p.x(WORLD.goal.x), p.y(WORLD.goal.y), 4.5, TOY.coral, { ring: TOY.coral })
  sceneText(g, 'goal', p.x(WORLD.goal.x), p.y(WORLD.goal.y) - 16, {
    size: 12,
    weight: 700,
    align: 'center',
    color: TOY.coral,
  })
  /* Toy car at the start pose. */
  c.save()
  c.translate(p.x(WORLD.start.x), p.y(WORLD.start.y))
  c.rotate(-WORLD.start.th)
  rr(g, -15, -8.5, 30, 17, 6)
  c.fillStyle = TOY.amber
  c.fill()
  c.strokeStyle = TOY.ink
  c.lineWidth = 2.5
  c.stroke()
  rr(g, -6, -5.5, 12, 11, 4)
  c.fillStyle = TOY.sky
  c.fill()
  c.stroke()
  c.restore()

  /* Toy calculator: the (ω, v) window as heat tiles. */
  toyPanel(g, calcBox.x, calcBox.y, calcBox.w, calcBox.h, '#ffffff', 14)
  sceneText(g, 'toy calculator · J(v, ω)', calcBox.x + 14, calcBox.y + 22, {
    size: 12,
    weight: 700,
    font: 'mono',
    color: '#475569',
  })
  const win = dynamicWindow()
  const gx = calcBox.x + 30
  const gy = calcBox.y + (wide ? 32 : 50)
  const gw = calcBox.w - 44
  const gh = calcBox.h - (wide ? 66 : 84)
  const cellW = gw / NW
  const cellH = gh / NV
  candidates.forEach((q, idx) => {
    const i = idx % NW
    const j = Math.floor(idx / NW)
    const x = gx + i * cellW
    const y = gy + (NV - 1 - j) * cellH
    rr(g, x + 1.5, y + 1.5, cellW - 3, cellH - 3, 5)
    c.fillStyle = !q.admissible ? '#e2e8f0' : t >= 0.3 ? ramp(TOYHEAT, norm(q)) : '#f1f5f9'
    c.fill()
    c.strokeStyle = q === chosen && t >= 0.85 ? TOY.ink : '#cbd5e1'
    c.lineWidth = q === chosen && t >= 0.85 ? 3.5 : 1.2
    c.stroke()
    if (!q.admissible) {
      sceneText(g, '×', x + cellW / 2, y + cellH / 2 + 4, {
        size: 12,
        weight: 700,
        align: 'center',
        color: TOY.coral,
      })
    }
  })
  sceneText(g, `ω ${win.w[0].toFixed(1)}…${win.w[1].toFixed(1)} →`, gx + gw / 2, calcBox.y + calcBox.h - 9, {
    size: 12,
    weight: 600,
    font: 'mono',
    align: 'center',
    color: '#475569',
  })
  if (chosen && t >= 0.85) {
    sceneText(
      g,
      `picked v ${chosen.v.toFixed(2)} · ω ${chosen.w.toFixed(2)}`,
      wide ? calcBox.x + calcBox.w - 14 : calcBox.x + 14,
      wide ? calcBox.y + 22 : calcBox.y + 38,
      { size: 12, weight: 700, align: wide ? 'right' : 'left', color: TOY.coral },
    )
  }
}

export const dwaFigure: FigureSpec = {
  id: 'canvas-dwa',
  title: 'Clearance gain trades speed against obstacle distance',
  summary:
    'The Dynamic Window Approach maximizes J(v, \u03c9) over the reachable velocity window and selects the best admissible arc.',
  controls: [
    {
      kind: 'Slider',
      id: 'dwa-w3',
      label: 'DWA clearance w_3',
      min: 0.05,
      max: 0.9,
      step: 0.05,
      value: 0.45,
      unit: '',
    },
  ],
  frames: [
    {
      caption:
        'The dynamic window is the box of speeds and turn rates the wheels can reach in one step.',
      t: 0.1,
    },
    {
      caption: 'Inside it, J ranks every pair on heading, speed and clearance; the brakes prune what cannot stop.',
      t: 0.55,
    },
    {
      caption: 'The argmax picks one arc, trading speed against clearance.',
      t: 1,
    },
  ],
  height: (cssWidth) => (cssWidth < 560 ? 400 : Math.min(440, Math.max(300, cssWidth * 0.5))),
  draw,
  alt: { title: 'Toy City Drive — crayon arcs and a J calculator', draw: drawAltDwa },
}

/* The planner core is pure and exported so numeric checks can drive it. */
export { WORLD, dynamicWindow, rollout, sampleWindow }

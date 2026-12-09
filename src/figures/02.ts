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
import { Plot } from './kernel'
import type { Box, Frame, Projection } from './kernel'
import type { FigureCanvas, FigureParams, FigureSpec, FrameState } from './types'

/* ---------- shared helpers ---------- */

const numberParam = (params: FigureParams, key: string, fallback: number): number => {
  const value = params[key]
  return typeof value === 'number' ? value : fallback
}

const stringParam = (params: FigureParams, key: string, fallback: string): string => {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
}

/* Axis tick text, the same rule Plot.axes applies through Plot.fmt, kept
   local because the typed kernel surface does not expose fmt. */
const tickText = (value: number, step: number): string => {
  if (Math.abs(value) < 1e-9) return '0'
  const digits = Math.abs(step) < 1 ? Math.min(3, -Math.floor(Math.log(Math.abs(step)) / Math.LN10)) : 0
  return value.toFixed(digits)
}

const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value))

/* Frame t as a position on a finite storyboard, rounded to the nearest frame. */

/* The box a text run occupies at an anchor, in the face and alignment it is
   drawn with. Static labels feed these boxes to the label placer so no mark
   label lands on chrome. */
const textBox = (
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: Readonly<{
    size?: number
    weight?: number
    font?: string
    align?: CanvasTextAlign
    baseline?: CanvasTextBaseline
  }> = {},
): Rect => {
  const size = options.size ?? Plot.SIZE.tick
  const width = partWidth(c, { text, font: options.font ?? Plot.FONT, weight: options.weight ?? 500 }, size)
  const height = size * 1.2
  const align = options.align ?? 'left'
  const baseline = options.baseline ?? 'middle'
  const left = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x
  const top = baseline === 'top' ? y : baseline === 'bottom' ? y - height : y - height / 2
  return { left, top, width, height }
}

const point = (x: number, y: number): readonly [number, number] => [x, y]

type Side = 'right' | 'left' | 'above' | 'below'

const SIDES: ReadonlyArray<Side> = ['right', 'above', 'below', 'left']

type Rect = Readonly<{ left: number; top: number; width: number; height: number }>

/* The slot Plot.place would use for a label on one side of an anchor. */
const sideBox = (side: Side, px: number, py: number, tw: number, th: number, gap = 8): Rect =>
  side === 'right'
    ? { left: px + gap, top: py - th / 2, width: tw, height: th }
    : side === 'left'
      ? { left: px - gap - tw, top: py - th / 2, width: tw, height: th }
      : side === 'above'
        ? { left: px - tw / 2, top: py - gap - th, width: tw, height: th }
        : { left: px - tw / 2, top: py + gap, width: tw, height: th }

type LabelPart = Readonly<{ text: string; font: string; weight: number }>

const partWidth = (c: CanvasRenderingContext2D, part: LabelPart, size: number): number => {
  c.save()
  c.font = `${part.weight} ${Math.max(Plot.SIZE.min, size)}px ${part.font}`
  const width = c.measureText(part.text).width
  c.restore()
  return width
}

const partsWidth = (
  c: CanvasRenderingContext2D,
  parts: ReadonlyArray<LabelPart>,
  size: number,
): number => parts.reduce((total, part) => total + partWidth(c, part, size), 0)

/* A label is a run of parts, so a name stays serif while its value is set in
   the monospace readout face on the same baseline. */
const drawParts = (
  c: CanvasRenderingContext2D,
  parts: ReadonlyArray<LabelPart>,
  x: number,
  y: number,
  size: number,
  color: string,
): void => {
  let cursor = x
  parts.forEach((part) => {
    Plot.text(c, part.text, cursor, y, { size, weight: part.weight, color, font: part.font })
    cursor += partWidth(c, part, size)
  })
}

const drawLeader = (
  c: CanvasRenderingContext2D,
  box: Rect,
  ax: number,
  ay: number,
  color: string,
): void => {
  c.save()
  c.strokeStyle = color
  c.lineWidth = Plot.LINE.hair
  c.globalAlpha = 0.5
  c.beginPath()
  c.moveTo(
    Math.max(box.left, Math.min(box.left + box.width, ax)),
    Math.max(box.top, Math.min(box.top + box.height, ay)),
  )
  c.lineTo(ax, ay)
  c.stroke()
  c.restore()
}

const overlapArea = (a: Rect, b: Rect): number => {
  const ox = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)
  const oy = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top)
  return ox > 0 && oy > 0 ? ox * oy : 0
}

/* Predicts the slot a label takes on one side: the first free candidate in
   the same order Plot.place uses, then its clamped fallback. */
const predictBox = (
  tw: number,
  th: number,
  px: number,
  py: number,
  avoid: ReadonlyArray<Rect>,
  placed: ReadonlyArray<Rect>,
  frame: Frame,
  prefer: Side,
  gap = 8,
): Rect => {
  const hits = (b: Rect): boolean =>
    avoid.concat(placed).some(
      (q) =>
        b.left < q.left + q.width + gap &&
        q.left < b.left + b.width + gap &&
        b.top < q.top + q.height + gap &&
        q.top < b.top + b.height + gap,
    )
  const order: ReadonlyArray<Side> = [prefer, 'right', 'above', 'below', 'left']
  for (const side of order) {
    const b = sideBox(side, px, py, tw, th, gap)
    const inside =
      b.left >= frame.left + 2 &&
      b.left + b.width <= frame.right - 2 &&
      b.top >= frame.top + 2 &&
      b.top + b.height <= frame.bottom - 2
    if (inside && !hits(b)) return b
  }
  const fallback = sideBox(prefer, px, py, tw, th, gap)
  return {
    left: clamp(fallback.left, frame.left + 2, frame.right - 2 - tw),
    top: clamp(fallback.top, frame.top + 2, frame.bottom - 2 - th),
    width: tw,
    height: th,
  }
}

type MarkLabel = Readonly<{
  parts: ReadonlyArray<LabelPart>
  at: readonly [number, number]
  color: string
  /* The leader can carry the series colour while the text stays ink. */
  leader?: string
  /* Distance from the anchor to the label box; larger clears a wide mark. */
  gap?: number
  /* First side to try; the placer still falls back around the anchor. */
  prefer?: Side
  /* Candidate x positions when the named structure spans a range (a door, the
     wall): the label points at the least crowded one. */
  anchors?: ReadonlyArray<number>
}>

/* Direct labels in the editorial faces. The side is chosen by predicting the
   placer's slot and costing its overlap, then the leader and the serif/mono
   runs are drawn by hand, because Plot.place always sets the sans face. */
const placeLabels = (
  g: FigureCanvas,
  project: Projection,
  frame: Frame,
  avoid: ReadonlyArray<Rect>,
  labels: ReadonlyArray<MarkLabel>,
): void => {
  const c = g.ctx
  const size = Plot.SIZE.tick
  const th = size * 1.25
  const placed: Rect[] = []
  labels.forEach((label) => {
    const tw = partsWidth(c, label.parts, size)
    const gap = label.gap ?? 8
    const prefer = label.prefer ?? 'right'
    const order: ReadonlyArray<Side> = [prefer, ...SIDES.filter((side) => side !== prefer)]
    const ay = project.y(label.at[1])
    const candidates = label.anchors ?? [label.at[0]]
    let bestX = candidates[0] ?? 0
    let bestSide: Side = prefer
    let bestBox: Rect | null = null
    let bestCost = Infinity
    /* If the first distance has no free slot, step further out before
       accepting an overlap; the leader grows instead of the label colliding. */
    for (const gapTry of [gap, gap + 10, gap + 20, gap + 30]) {
      candidates.forEach((x) => {
        const px = project.x(x)
        order.forEach((side) => {
          const box = predictBox(tw, th, px, ay, avoid, placed, frame, side, gapTry)
          let cost = 0
          avoid.forEach((q) => {
            cost += overlapArea(box, q)
          })
          placed.forEach((q) => {
            if (overlapArea(box, q) > 0) cost += 1e6
          })
          if (cost < bestCost) {
            bestCost = cost
            bestBox = box
            bestSide = side
            bestX = x
          }
        })
      })
      if (bestCost === 0) break
    }
    const box =
      bestBox ?? predictBox(tw, th, project.x(bestX), ay, avoid, placed, frame, bestSide, gap)
    placed.push(box)
    drawLeader(c, box, project.x(bestX), ay, label.leader ?? label.color)
    drawParts(c, label.parts, box.left, box.top + th / 2, size, label.color)
  })
}

/* Deterministic LCG + Box-Muller normal, exactly the source's generator, so
   the sample clouds and particle sets are identical to the static reports. */
type Rng = Readonly<{ u: () => number; n: () => number }>

const makeRng = (seed: number): Rng => {
  let s = seed >>> 0
  const u = (): number => {
    s = (s * 1664525 + 1013904223) >>> 0
    return (s + 0.5) / 4294967296
  }
  const n = (): number => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u())
  return { u, n }
}

/* Velocity motion model: a pose integrated along a circular arc. */
type Pose = readonly [number, number, number]

const motionStep = (x: number, y: number, th: number, v: number, w: number, dt: number): Pose => {
  if (Math.abs(w) < 1e-4) {
    return [x + v * dt * Math.cos(th), y + v * dt * Math.sin(th), th]
  }
  const r = v / w
  return [
    x - r * Math.sin(th) + r * Math.sin(th + w * dt),
    y + r * Math.cos(th) - r * Math.cos(th + w * dt),
    th + w * dt,
  ]
}

/* A claim band across the top of the plate: a colour pip, the sentence as
   runs, and a hairline that separates it from the plot below. Prose is set in
   the editorial serif, numbers in the monospace readout face. */
type ClaimRun = Readonly<{
  text: string
  color: string
  font?: string
  size?: number
  weight?: number
}>

const NOTE = '#787168'

const claimBand = (g: FigureCanvas, runs: ReadonlyArray<ClaimRun>, pip: string): void => {
  const c = g.ctx
  const y = 17
  c.save()
  c.fillStyle = pip
  c.fillRect(10, y - 4, 8, 8)
  c.restore()
  let x = 26
  runs.forEach((run) => {
    x += Plot.text(c, run.text, x, y, {
      size: run.size ?? Plot.SIZE.tick,
      weight: run.weight ?? 600,
      color: run.color,
      font: run.font ?? Plot.SERIF,
    })
  })
  c.save()
  c.strokeStyle = Plot.COLOR.rule
  c.lineWidth = Plot.LINE.hair
  c.beginPath()
  c.moveTo(8, 32.5)
  c.lineTo(g.w - 8, 32.5)
  c.stroke()
  c.restore()
}

/* A y-axis title turned on its side, so the claim band keeps the top strip. */
const sideTitle = (c: CanvasRenderingContext2D, text: string, x: number, midY: number): void => {
  c.save()
  c.translate(x, midY)
  c.rotate(-Math.PI / 2)
  Plot.text(c, text, 0, 0, {
    size: Plot.SIZE.tick,
    weight: 600,
    color: Plot.COLOR.muted,
    align: 'center',
    font: Plot.SERIF,
  })
  c.restore()
}

const axisTitle = (
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  align: CanvasTextAlign,
): void => {
  Plot.text(c, text, x, y, {
    size: Plot.SIZE.tick,
    weight: 600,
    color: Plot.COLOR.muted,
    align,
    baseline: 'bottom',
    font: Plot.SERIF,
  })
}

const mutedNote = (c: CanvasRenderingContext2D, text: string, x: number, y: number): void => {
  Plot.text(c, text, x, y, {
    size: Plot.SIZE.tick,
    weight: 300,
    color: NOTE,
    baseline: 'bottom',
    font: Plot.SERIF,
  })
}

/* ---------- Figure 1: canvas-banana ---------- */

type CloudPreset = Readonly<{ v: number; w: number; sth: number; a3: number }>

const bananaPreset: CloudPreset = { v: 1.1, w: 0.35, sth: 0.42, a3: 0.12 }

const cloudPresets: Readonly<Record<string, CloudPreset>> = {
  low: { v: 1.0, w: 0.25, sth: 0.08, a3: 0.02 },
  banana: bananaPreset,
  turn: { v: 1.2, w: 0.85, sth: 0.36, a3: 0.18 },
}

const presetFor = (key: string): CloudPreset => cloudPresets[key] ?? bananaPreset

/* Eigen-decomposition of a 2x2 covariance into a 95% ellipse (2.447 sigma),
   with the axis-aligned radii the domain needs. */
type Ellipse = Readonly<{
  major: number
  minor: number
  angle: number
  rx: number
  ry: number
}>

const ellipseOf = (cxx: number, cxy: number, cyy: number): Ellipse => {
  const tr = cxx + cyy
  const det = Math.max(1e-9, cxx * cyy - cxy * cxy)
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det))
  const l1 = Math.max(1e-6, tr / 2 + disc)
  const l2 = Math.max(1e-6, tr / 2 - disc)
  const angle = 0.5 * Math.atan2(2 * cxy, cxx - cyy)
  const major = Math.sqrt(l1) * 2.447
  const minor = Math.sqrt(l2) * 2.447
  return {
    major,
    minor,
    angle,
    rx: Math.hypot(major * Math.cos(angle), minor * Math.sin(angle)),
    ry: Math.hypot(major * Math.sin(angle), minor * Math.cos(angle)),
  }
}

const strokeEllipse = (
  g: FigureCanvas,
  p: Projection,
  mx: number,
  my: number,
  e: Ellipse,
  color: string,
  dashed: boolean,
): void => {
  const c = g.ctx
  c.save()
  c.translate(p.x(mx), p.y(my))
  c.rotate(-e.angle)
  c.strokeStyle = color
  c.lineWidth = Plot.LINE.data
  c.setLineDash(dashed ? [6, 4] : [])
  c.beginPath()
  c.ellipse(0, 0, e.major * p.k, e.minor * p.k, 0, 0, Math.PI * 2)
  c.stroke()
  c.restore()
}

const drawBanana = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const C = Plot.COLOR
  const S = Plot.SIZE
  const L = Plot.LINE
  const c = g.ctx
  const compact = Plot.compact(g)
  const dt = 2.2
  const sx0 = 0.04
  const sy0 = 0.04
  /* The default radio follows the storyboard regime; an explicit choice wins. */
  const presetKey = stringParam(params, 'cloud-preset', 'banana')
  const preset = presetFor(presetKey)
  /* The storyboard is a guided read of the same cloud: it never fights the
     controls, so stepping always changes what is on the plate. */
  const stage = Math.round(clamp(frame.t, 0, 1) * 3)
  const showUkf = stage >= 1
  const showEkf = stage >= 2
  const showVerdict = stage >= 3

  /* The source's preset radios write the sliders. This host is stateless, so
     a slider still on its declared default defers to the preset; once moved,
     the slider owns its parameter. */
  const sliderOrDefault = (id: string, fallback: number, fromPreset: number): number => {
    const value = numberParam(params, id, fallback)
    return value === fallback ? fromPreset : value
  }
  const v = sliderOrDefault('bn-v', 1.1, preset.v)
  const om = sliderOrDefault('bn-w', 0.35, preset.w)
  const sth = sliderOrDefault('bn-sth', 0.42, preset.sth)
  const a3 = sliderOrDefault('bn-a3', 0.12, preset.a3)
  const sv = Math.sqrt(0.02 * v * v + 0.02 * om * om)
  const sw = Math.sqrt(a3 * v * v + 0.05 * om * om)

  /* 500 Monte Carlo samples through the noisy velocity model. The normal
     draws are consumed in argument order: x, y, theta, v, omega. */
  const rng = makeRng(1337)
  const samples: Pose[] = []
  let mcX = 0
  let mcY = 0
  for (let i = 0; i < 500; i++) {
    const q = motionStep(
      rng.n() * sx0,
      rng.n() * sy0,
      rng.n() * sth,
      v + rng.n() * sv,
      om + rng.n() * sw,
      dt,
    )
    samples.push(q)
    mcX += q[0]
    mcY += q[1]
  }
  mcX /= samples.length
  mcY /= samples.length

  /* EKF: first-order propagation through the numerical Jacobian at the mean. */
  const ekf = motionStep(0, 0, 0, v, om, dt)
  const eps = 1e-4
  const thp = motionStep(0, 0, eps, v, om, dt)
  const vp = motionStep(0, 0, 0, v + eps, om, dt)
  const wp = motionStep(0, 0, 0, v, om + eps, dt)
  const derivatives: ReadonlyArray<readonly [number, number, number]> = [
    [(thp[0] - ekf[0]) / eps, (thp[1] - ekf[1]) / eps, sth],
    [(vp[0] - ekf[0]) / eps, (vp[1] - ekf[1]) / eps, sv],
    [(wp[0] - ekf[0]) / eps, (wp[1] - ekf[1]) / eps, sw],
  ]
  let exx = sx0 * sx0
  let eyy = sy0 * sy0
  let exy = 0
  derivatives.forEach((d) => {
    exx += d[0] * d[0] * d[2] * d[2]
    eyy += d[1] * d[1] * d[2] * d[2]
    exy += d[0] * d[1] * d[2] * d[2]
  })

  /* UKF: 2n+1 sigma points through the true non-linear motion, then weighted
     mean and covariance recovery. */
  const nDim = 5
  const alpha = 0.6
  const beta = 2
  const lam = alpha * alpha * nDim - nDim
  const stds: ReadonlyArray<number> = [sx0, sy0, sth, sv, sw]
  const base: ReadonlyArray<number> = [0, 0, 0, v, om]
  const sigmas: number[][] = [base.slice()]
  const ss = Math.sqrt(nDim + lam)
  for (let i = 0; i < nDim; i++) {
    const a = base.slice()
    const b = base.slice()
    a[i] = (a[i] ?? 0) + ss * (stds[i] ?? 0)
    b[i] = (b[i] ?? 0) - ss * (stds[i] ?? 0)
    sigmas.push(a, b)
  }
  const wm: number[] = [lam / (nDim + lam)]
  const wc: number[] = [lam / (nDim + lam) + (1 - alpha * alpha + beta)]
  for (let i = 1; i <= 2 * nDim; i++) {
    wm.push(1 / (2 * (nDim + lam)))
    wc.push(1 / (2 * (nDim + lam)))
  }
  const ukfPts = sigmas.map((a) =>
    motionStep(a[0] ?? 0, a[1] ?? 0, a[2] ?? 0, a[3] ?? 0, a[4] ?? 0, dt),
  )
  let ux = 0
  let uy = 0
  ukfPts.forEach((q, i) => {
    ux += (wm[i] ?? 0) * q[0]
    uy += (wm[i] ?? 0) * q[1]
  })
  let uxx = 0
  let uxy = 0
  let uyy = 0
  ukfPts.forEach((q, i) => {
    const dx = q[0] - ux
    const dy = q[1] - uy
    const weight = wc[i] ?? 0
    uxx += weight * dx * dx
    uxy += weight * dx * dy
    uyy += weight * dy * dy
  })

  const end = motionStep(0, 0, 0, v, om, dt)
  const ekfEllipse = ellipseOf(exx, exy, eyy)
  const ukfEllipse = ellipseOf(uxx, uxy, uyy)
  const ekfErr = Math.hypot(ekf[0] - mcX, ekf[1] - mcY)
  const ukfErr = Math.hypot(ux - mcX, uy - mcY)

  /* The domain has to hold the cloud, both means, both 95% ellipses and the
     nominal end pose. */
  const pad = 0.3
  const xMin =
    Math.min(0, mcX, ekf[0], ux, ekf[0] - ekfEllipse.rx, ux - ukfEllipse.rx) - pad
  const xMax =
    Math.max(0, mcX, ekf[0], ux, end[0], ekf[0] + ekfEllipse.rx, ux + ukfEllipse.rx) + pad
  const yMin =
    Math.min(0, mcY, ekf[1], uy, ekf[1] - ekfEllipse.ry, uy - ukfEllipse.ry) - pad
  const yMax =
    Math.max(0, mcY, ekf[1], uy, end[1], ekf[1] + ekfEllipse.ry, uy + ukfEllipse.ry) + pad

  const box: Box = { x: 52, y: 40, w: g.w - 70, h: g.h - 92 }
  const p = Plot.axes(g, {
    box,
    x: [xMin, xMax],
    y: [yMin, yMax],
    xTicks: 5,
    yTicks: 4,
    grid: false,
  })
  const F = p.frame
  const titleX = Math.max(10, F.left - 44)
  const titleY = (F.top + F.bottom) / 2
  axisTitle(c, 'x [m]', F.right, g.h - 2, 'right')
  sideTitle(c, 'y [m]', titleX, titleY)
  if (!compact) mutedNote(c, '500 samples · 95%', F.left, g.h - 2)

  if (showVerdict) claimBand(
    g,
    compact
      ? [
          { text: 'EKF ', color: C.ink },
          { text: `${ekfErr.toFixed(2)} m`, color: C.counter, font: Plot.MONO, size: S.tick, weight: 400 },
          { text: ' · UKF ', color: C.ink },
          { text: `${ukfErr.toFixed(2)} m`, color: C.system, font: Plot.MONO, size: S.tick, weight: 400 },
          { text: ' vs ', color: C.ink },
          { text: 'mean', color: C.reference },
        ]
      : [
          { text: 'EKF overshoots by ', color: C.ink },
          { text: `${ekfErr.toFixed(2)} m`, color: C.counter, font: Plot.MONO, size: S.tick, weight: 400 },
          { text: '; UKF is ', color: C.ink },
          { text: `${ukfErr.toFixed(2)} m`, color: C.system, font: Plot.MONO, size: S.tick, weight: 400 },
          { text: ' from the ', color: C.ink },
          { text: 'cloud mean', color: C.reference },
          { text: '.', color: C.ink },
        ],
    C.counter,
  )

  /* Nominal curved path: a guide, so it takes the chrome tier, hairline rule. */
  c.save()
  c.strokeStyle = C.rule
  c.lineWidth = L.hair
  c.beginPath()
  for (let k = 0; k <= 50; k++) {
    const q = motionStep(0, 0, 0, v, om, (dt * k) / 50)
    if (!k) c.moveTo(p.x(q[0]), p.y(q[1]))
    else c.lineTo(p.x(q[0]), p.y(q[1]))
  }
  c.stroke()
  c.restore()

  c.save()
  c.beginPath()
  c.rect(F.left, F.top, F.right - F.left, F.bottom - F.top)
  c.clip()
  c.fillStyle = Plot.tint(C.tick, 0.5, 0.45)
  samples.forEach((q) => {
    c.beginPath()
    c.arc(p.x(q[0]), p.y(q[1]), 1.8, 0, Math.PI * 2)
    c.fill()
  })
  c.restore()

  if (showEkf) strokeEllipse(g, p, ekf[0], ekf[1], ekfEllipse, C.counter, true)
  if (showUkf) strokeEllipse(g, p, ux, uy, ukfEllipse, C.system, false)

  /* Means carry redundant marker shapes, so colour is never the only channel. */
  c.save()
  if (showEkf) {
    c.fillStyle = C.counter
    c.fillRect(p.x(ekf[0]) - 5, p.y(ekf[1]) - 5, 10, 10)
  }
  if (showUkf) {
    c.fillStyle = C.system
    c.beginPath()
    c.arc(p.x(ux), p.y(uy), 5, 0, Math.PI * 2)
    c.fill()
  }
  c.strokeStyle = C.reference
  c.lineWidth = L.data
  c.beginPath()
  c.arc(p.x(mcX), p.y(mcY), 7, 0, Math.PI * 2)
  c.stroke()
  c.fillStyle = C.ink
  c.beginPath()
  c.arc(p.x(0), p.y(0), 3, 0, Math.PI * 2)
  c.fill()
  c.restore()

  /* Every static text box on the plate is reserved before the mark labels are
     placed, so a label can never land on a tick, a title, the claim or the
     note. Then the marks themselves are reserved. */
  const placeFrame: Frame = { left: F.left, top: F.top, right: F.right, bottom: F.bottom }
  const xticks = Plot.ticks(xMin, xMax, 5)
  const yticks = Plot.ticks(yMin, yMax, 4)
  const xStep = xticks.length > 1 ? Math.abs((xticks[1] ?? 0) - (xticks[0] ?? 0)) : 1
  const yStep = yticks.length > 1 ? Math.abs((yticks[1] ?? 0) - (yticks[0] ?? 0)) : 1
  const sideWidth = partWidth(c, { text: 'y [m]', font: Plot.SERIF, weight: 600 }, S.tick)
  const avoid: Rect[] = [
    { left: 6, top: 5, width: g.w - 12, height: 24 },
    { left: titleX - S.tick * 0.6, top: titleY - sideWidth / 2, width: S.tick * 1.2, height: sideWidth },
    textBox(c, 'x [m]', F.right, g.h - 2, {
      font: Plot.SERIF,
      weight: 600,
      align: 'right',
      baseline: 'bottom',
    }),
    ...xticks.map((value) =>
      textBox(c, tickText(value, xStep), p.x(value), F.bottom + 9, {
        align: 'center',
        baseline: 'top',
      }),
    ),
    ...yticks.map((value) =>
      textBox(c, tickText(value, yStep), F.left - 7, p.y(value), { align: 'right' }),
    ),
  ]
  if (!compact) {
    avoid.push(
      textBox(c, '500 samples · 95%', F.left, g.h - 2, {
        font: Plot.SERIF,
        weight: 300,
        baseline: 'bottom',
      }),
    )
  }
  samples.forEach((q) => {
    avoid.push({ left: p.x(q[0]) - 2, top: p.y(q[1]) - 2, width: 4, height: 4 })
  })
  avoid.push(
    { left: p.x(0) - 4, top: p.y(0) - 4, width: 8, height: 8 },
    { left: p.x(mcX) - 9, top: p.y(mcY) - 9, width: 18, height: 18 },
  )
  /* the ellipse strokes as their bounding boxes, so no label crosses them */
  if (showEkf) {
    avoid.push(
      { left: p.x(ekf[0]) - 6, top: p.y(ekf[1]) - 6, width: 12, height: 12 },
      {
        left: p.x(ekf[0]) - ekfEllipse.rx * p.k - 2,
        top: p.y(ekf[1]) - ekfEllipse.ry * p.k - 2,
        width: 2 * ekfEllipse.rx * p.k + 4,
        height: 2 * ekfEllipse.ry * p.k + 4,
      },
    )
  }
  if (showUkf) {
    avoid.push(
      { left: p.x(ux) - 6, top: p.y(uy) - 6, width: 12, height: 12 },
      {
        left: p.x(ux) - ukfEllipse.rx * p.k - 2,
        top: p.y(uy) - ukfEllipse.ry * p.k - 2,
        width: 2 * ukfEllipse.rx * p.k + 4,
        height: 2 * ukfEllipse.ry * p.k + 4,
      },
    )
  }
  const serif = (text: string): LabelPart => ({ text, font: Plot.SERIF, weight: 600 })
  const labels: MarkLabel[] = [
    ...(showEkf
      ? [
          {
            parts: [serif('EKF')],
            at: point(ekf[0] + ekfEllipse.rx, ekf[1]),
            color: C.ink,
            leader: C.counter,
            gap: 12,
          },
        ]
      : []),
    ...(showUkf
      ? [
          {
            parts: [serif('UKF')],
            at: point(ux - ukfEllipse.rx, uy),
            color: C.ink,
            leader: C.system,
            gap: 12,
          },
        ]
      : []),
  ]
  placeLabels(g, p, placeFrame, avoid, labels)

  Plot.describe(
    g.canvas,
    `At the peak bend, EKF overshoots the curved uncertainty by ${ekfErr.toFixed(2)} m while UKF sigma points track the banana mean within ${ukfErr.toFixed(2)} m.`,
    'Metric plot of the true pose and Monte Carlo cloud with EKF and UKF means and 95% uncertainty ellipses.',
  )
}

/* Toy-box alternative: the Monte Carlo cloud as candy floss. The same 500
   samples, the same UKF sigma points (now lollipop sticks from the UKF
   mean) and the same Jacobian EKF ellipse (now a rigid dashed hula hoop
   that cannot bend with the floss). */
const drawAltBanana = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const c = g.ctx
  const dt = 2.2
  const sx0 = 0.04
  const sy0 = 0.04
  const preset = presetFor(stringParam(params, 'cloud-preset', 'banana'))
  const stage = Math.round(clamp(frame.t, 0, 1) * 3)
  const sliderOrDefault = (id: string, fallback: number, fromPreset: number): number => {
    const value = numberParam(params, id, fallback)
    return value === fallback ? fromPreset : value
  }
  const v = sliderOrDefault('bn-v', 1.1, preset.v)
  const om = sliderOrDefault('bn-w', 0.35, preset.w)
  const sth = sliderOrDefault('bn-sth', 0.42, preset.sth)
  const a3 = sliderOrDefault('bn-a3', 0.12, preset.a3)
  const sv = Math.sqrt(0.02 * v * v + 0.02 * om * om)
  const sw = Math.sqrt(a3 * v * v + 0.05 * om * om)

  const rng = makeRng(1337)
  const samples: Pose[] = []
  let mcX = 0
  let mcY = 0
  for (let i = 0; i < 500; i++) {
    const q = motionStep(
      rng.n() * sx0,
      rng.n() * sy0,
      rng.n() * sth,
      v + rng.n() * sv,
      om + rng.n() * sw,
      dt,
    )
    samples.push(q)
    mcX += q[0]
    mcY += q[1]
  }
  mcX /= samples.length
  mcY /= samples.length

  const ekf = motionStep(0, 0, 0, v, om, dt)
  const eps = 1e-4
  const thp = motionStep(0, 0, eps, v, om, dt)
  const vp = motionStep(0, 0, 0, v + eps, om, dt)
  const wp = motionStep(0, 0, 0, v, om + eps, dt)
  const derivatives: ReadonlyArray<readonly [number, number, number]> = [
    [(thp[0] - ekf[0]) / eps, (thp[1] - ekf[1]) / eps, sth],
    [(vp[0] - ekf[0]) / eps, (vp[1] - ekf[1]) / eps, sv],
    [(wp[0] - ekf[0]) / eps, (wp[1] - ekf[1]) / eps, sw],
  ]
  let exx = sx0 * sx0
  let eyy = sy0 * sy0
  let exy = 0
  derivatives.forEach((d) => {
    exx += d[0] * d[0] * d[2] * d[2]
    eyy += d[1] * d[1] * d[2] * d[2]
    exy += d[0] * d[1] * d[2] * d[2]
  })
  const ekfEllipse = ellipseOf(exx, exy, eyy)

  const nDim = 5
  const alpha = 0.6
  const beta = 2
  const lam = alpha * alpha * nDim - nDim
  const stds: ReadonlyArray<number> = [sx0, sy0, sth, sv, sw]
  const base: ReadonlyArray<number> = [0, 0, 0, v, om]
  const sigmas: number[][] = [base.slice()]
  const ss = Math.sqrt(nDim + lam)
  for (let i = 0; i < nDim; i++) {
    const a = base.slice()
    const b = base.slice()
    a[i] = (a[i] ?? 0) + ss * (stds[i] ?? 0)
    b[i] = (b[i] ?? 0) - ss * (stds[i] ?? 0)
    sigmas.push(a, b)
  }
  const wm: number[] = [lam / (nDim + lam)]
  for (let i = 1; i <= 2 * nDim; i++) wm.push(1 / (2 * (nDim + lam)))
  const ukfPts = sigmas.map((a) =>
    motionStep(a[0] ?? 0, a[1] ?? 0, a[2] ?? 0, a[3] ?? 0, a[4] ?? 0, dt),
  )
  let ux = 0
  let uy = 0
  ukfPts.forEach((q, i) => {
    ux += (wm[i] ?? 0) * q[0]
    uy += (wm[i] ?? 0) * q[1]
  })
  const ekfErr = Math.hypot(ekf[0] - mcX, ekf[1] - mcY)
  const ukfErr = Math.hypot(ux - mcX, uy - mcY)
  const end = motionStep(0, 0, 0, v, om, dt)

  altBackground(g, '#fdf2f8', '#e0f2fe', {
    seed: 12,
    speckles: 50,
    speckleColor: '#ec4899',
    maxR: 2.2,
  })
  titleBlock(g, '500 samples through the noisy motion model', 'Candy Floss Cloud', {
    accent: TOY.pink,
  })

  const pad = 0.3
  const xMin = Math.min(0, mcX, ekf[0], ux, ekf[0] - ekfEllipse.rx) - pad
  const xMax = Math.max(0, mcX, ekf[0], ux, end[0], ekf[0] + ekfEllipse.rx) + pad
  const yMin = Math.min(0, mcY, ekf[1], uy, ekf[1] - ekfEllipse.ry) - pad
  const yMax = Math.max(0, mcY, ekf[1], uy, end[1], ekf[1] + ekfEllipse.ry) + pad
  const box = { x: 24, y: 82, w: g.w - 48, h: Math.max(130, g.h - 108) }
  const p = makeProject(box, [xMin, xMax], [yMin, yMax])
  toyPanel(g, box.x - 6, box.y - 6, box.w + 12, box.h + 12, 'rgba(255,255,255,0.65)', 16)

  samples.forEach((q, i) => {
    c.fillStyle = CANDY[i % CANDY.length] ?? TOY.pink
    c.globalAlpha = 0.5
    c.beginPath()
    c.arc(p.x(q[0]), p.y(q[1]), 2.1, 0, Math.PI * 2)
    c.fill()
  })
  c.globalAlpha = 1

  if (stage >= 1) {
    const sorted = ukfPts
      .map((q) => [p.x(q[0]), p.y(q[1])] as const)
      .sort((a, b) => Math.atan2(a[1] - p.y(uy), a[0] - p.x(ux)) - Math.atan2(b[1] - p.y(uy), b[0] - p.x(ux)))
    const loop = [...sorted, ...(sorted[0] ? [sorted[0]] : [])]
    chunkPath(g, loop, TOY.teal, 3, { alpha: 0.85 })
    ukfPts.forEach((q) => {
      c.save()
      c.strokeStyle = TOY.ink
      c.lineWidth = 2
      c.beginPath()
      c.moveTo(p.x(ux), p.y(uy))
      c.lineTo(p.x(q[0]), p.y(q[1]))
      c.stroke()
      c.restore()
      toyDot(g, p.x(q[0]), p.y(q[1]), 5.5, TOY.teal)
    })
  }

  if (stage >= 2) {
    c.save()
    c.translate(p.x(ekf[0]), p.y(ekf[1]))
    c.rotate(-ekfEllipse.angle)
    c.strokeStyle = TOY.ink
    c.lineWidth = 3
    c.setLineDash([9, 6])
    c.beginPath()
    c.ellipse(0, 0, ekfEllipse.major * p.k, ekfEllipse.minor * p.k, 0, 0, Math.PI * 2)
    c.stroke()
    c.restore()
    sceneText(
      g,
      Plot.compact(g) ? 'EKF hoop' : 'EKF hula hoop (rigid)',
      Math.min(g.w - 170, p.x(ekf[0]) + ekfEllipse.major * p.k * 0.6),
      Math.max(box.y + 18, p.y(ekf[1]) - ekfEllipse.major * p.k * 0.5),
      { size: 12, weight: 700 },
    )
  }

  toyDot(g, p.x(0), p.y(0), 5, '#94a3b8')
  if (stage >= 3) {
    const compact = Plot.compact(g)
    toyDot(g, p.x(mcX), p.y(mcY), 7, TOY.amber)
    toyDot(g, p.x(ux), p.y(uy), 6, TOY.teal)
    toyDot(g, p.x(ekf[0]), p.y(ekf[1]), 6, TOY.coral)
    if (!compact) {
      sceneText(g, 'true mean', p.x(mcX) - 10, p.y(mcY) + 26, {
        size: 12,
        weight: 700,
        align: 'right',
      })
      sceneText(g, 'UKF', p.x(ux) - 10, p.y(uy) + 22, {
        size: 12,
        weight: 700,
        align: 'right',
        color: '#0f766e',
      })
      sceneText(g, 'EKF', p.x(ekf[0]) + 14, p.y(ekf[1]) - 16, {
        size: 12,
        weight: 700,
        color: TOY.coral,
      })
    }
    sceneText(
      g,
      compact
        ? `EKF ${ekfErr.toFixed(2)} m off · UKF ${ukfErr.toFixed(2)} m`
        : `EKF off by ${ekfErr.toFixed(2)} m · UKF off by ${ukfErr.toFixed(2)} m`,
      box.x + 6,
      box.y + box.h + 22,
      { size: 13, weight: 700, font: 'mono' },
    )
  }
}

const bananaFigure: FigureSpec = {
  id: 'canvas-banana',
  title: 'EKF linearisation overshoots while UKF sigma points track the banana mean',
  summary:
    'At the peak bend, EKF overshoots the curved uncertainty while UKF sigma points track the banana mean.',
  controls: [
    {
      kind: 'Radio',
      name: 'cloud-preset',
      label: 'Noise regime',
      /* The source defaults to the banana regime; the host checks the first
         option, so it leads here. */
      options: [
        { value: 'banana', label: 'Banana regime' },
        { value: 'low', label: 'Low noise' },
        { value: 'turn', label: 'Sharp turn' },
      ],
    },
    { kind: 'Slider', id: 'bn-v', label: 'Velocity v', min: 0.4, max: 1.6, step: 0.1, value: 1.1, unit: ' m/s' },
    { kind: 'Slider', id: 'bn-w', label: 'Turn rate ω', min: 0.05, max: 1.1, step: 0.05, value: 0.35, unit: ' rad/s' },
    { kind: 'Slider', id: 'bn-sth', label: 'Initial σθ', min: 0.05, max: 0.65, step: 0.03, value: 0.42, unit: ' rad' },
    { kind: 'Slider', id: 'bn-a3', label: 'Rotational noise α3', min: 0.01, max: 0.28, step: 0.01, value: 0.12, unit: '' },
  ],
  height: (cssWidth) => (cssWidth < 560 ? 320 : 400),
  frames: [
    {
      t: 0,
      caption: 'Five hundred samples through the noisy motion model: the true 95% cloud.',
    },
    {
      t: 1 / 3,
      caption: 'The UKF sends sigma points through that same nonlinear model, so its ellipse bends with the cloud.',
    },
    {
      t: 2 / 3,
      caption: 'The EKF linearises at the mean instead; its ellipse is a tangent and stays flat.',
    },
    {
      t: 1,
      caption: 'Where the cloud curls, the EKF overshoots it while the UKF stays near the cloud mean.',
    },
  ],
  draw: drawBanana,
  alt: { title: 'Candy Floss Cloud — toy sampling', draw: drawAltBanana },
}

/* ---------- Figure 2: canvas-mcl ---------- */

const doors: ReadonlyArray<number> = [18, 42, 74]
const corridorMax = 100

type Particle = Readonly<{ x: number; w: number }>

type MclState = Readonly<{
  particles: ReadonlyArray<Particle>
  kfMu: number
  kfVar: number
  trueX: number
  trueDir: 1 | -1
}>

/* The source corridor is bounded by walls, not wrapped into a ring: a pose
   that reaches an end reflects. Wrapping would teleport the robot past a door
   without ever sensing it. */
const reflect = (x: number): number => {
  const span = 2 * corridorMax
  const m = ((x % span) + span) % span
  return m <= corridorMax ? m : span - m
}

const advance = (
  x: number,
  dir: 1 | -1,
  u: number,
): Readonly<{ x: number; dir: 1 | -1 }> => {
  const next = x + dir * u
  if (next > corridorMax) return { x: 2 * corridorMax - next, dir: -1 }
  if (next < 0) return { x: -next, dir: 1 }
  return { x: next, dir }
}

const doorLikelihood = (x: number, seeDoor: boolean): number => {
  let maxG = 0
  for (const d of doors) {
    const q = Math.exp(-0.5 * Math.pow((x - d) / 2.8, 2))
    if (q > maxG) maxG = q
  }
  return seeDoor ? 0.06 + 0.94 * maxG : 0.94 - 0.86 * maxG
}

/* The initial sense-and-resample, which consumes only one uniform for r0.
   Like the source, it assumes the door sensor has fired: that first sense is
   what splits the belief across the three doors. */
const senseInitial = (particles: ReadonlyArray<Particle>, rng: Rng): ReadonlyArray<Particle> => {
  const n = particles.length
  let sum = 0
  const weighted = particles.map((q) => {
    const w = doorLikelihood(q.x, true)
    sum += w
    return { x: q.x, w }
  })
  const norm = sum || 1
  const normalized = weighted.map((q) => ({ x: q.x, w: q.w / norm }))
  const next: Particle[] = []
  const r0 = rng.u() / n
  let c = normalized[0]?.w ?? 0
  let idx = 0
  for (let i = 0; i < n; i++) {
    const u = r0 + i / n
    while (u > c && idx < n - 1) {
      idx++
      c += normalized[idx]?.w ?? 0
    }
    next.push({ x: normalized[idx]?.x ?? 0, w: 1 / n })
  }
  return next
}

const initialiseMcl = (rng: Rng, n: number): MclState => {
  const particles: Particle[] = []
  for (let i = 0; i < n; i++) particles.push({ x: rng.u() * corridorMax, w: 1 / n })
  return {
    particles: senseInitial(particles, rng),
    kfMu: 50,
    kfVar: 750,
    trueX: 18,
    trueDir: 1,
  }
}

const stepMcl = (state: MclState, rng: Rng, injectRate: number): MclState => {
  const n = state.particles.length
  const u = 12
  const truth = advance(state.trueX, state.trueDir, u)
  const trueX = truth.x
  const moved = state.particles.map((q) => ({
    x: reflect(q.x + u + rng.n() * 1.8),
    w: q.w,
  }))
  let kfMu = reflect(state.kfMu + u)
  let kfVar = state.kfVar + 1.8 * 1.8
  const seeDoor = doors.some((d) => Math.abs(trueX - d) < 4.5)

  let sum = 0
  const weighted = moved.map((q) => {
    const w = doorLikelihood(q.x, seeDoor)
    sum += w
    return { x: q.x, w }
  })
  const norm = sum || 1
  const normalized = weighted.map((q) => ({ x: q.x, w: q.w / norm }))

  if (seeDoor) {
    let near = doors[0] ?? 0
    let bd = Infinity
    doors.forEach((d) => {
      if (Math.abs(kfMu - d) < bd) {
        bd = Math.abs(kfMu - d)
        near = d
      }
    })
    const K = kfVar / (kfVar + 9)
    kfMu += K * (near - kfMu)
    kfVar = (1 - K) * kfVar
  }

  const next: Particle[] = []
  const r0 = rng.u() / n
  let c = normalized[0]?.w ?? 0
  let idx = 0
  for (let i = 0; i < n; i++) {
    if (rng.u() < injectRate) {
      next.push({ x: rng.u() * corridorMax, w: 1 / n })
    } else {
      const U = r0 + i / n
      while (U > c && idx < n - 1) {
        idx++
        c += normalized[idx]?.w ?? 0
      }
      next.push({ x: (normalized[idx]?.x ?? 0) + rng.n() * 0.35, w: 1 / n })
    }
  }
  return { particles: next, kfMu, kfVar, trueX, trueDir: truth.dir }
}

/* The source is an interactive session: init, Move + Sense presses, then a
   Kidnap press. The host has no buttons, so the session is replayed from the
   same seed for the chosen number of steps; the kidnap is applied to the true
   pose afterwards, exactly as the button does, so the cloud is left behind
   and injection is the only way back. */
const replayMcl = (n: number, steps: number, injectRate: number, kidnap: boolean): MclState => {
  const rng = makeRng(77 + n)
  let state = initialiseMcl(rng, n)
  for (let i = 0; i < steps; i++) state = stepMcl(state, rng, injectRate)
  if (kidnap) {
    state = { ...state, trueX: state.trueX < 50 ? 74 : 18 }
  }
  return state
}

type Cluster = Readonly<{ lo: number; hi: number; centre: number; peak: number }>

/* Contiguous runs of bins above a share of the tallest bar, with near runs
   merged: one run per door hypothesis still alive in the cloud. */
const clustersOf = (counts: ReadonlyArray<number>, maxC: number): ReadonlyArray<Cluster> => {
  const threshold = Math.max(2, maxC * 0.45)
  const runs: Array<{ lo: number; hi: number }> = []
  let start = -1
  for (let i = 0; i <= counts.length; i++) {
    const count = i < counts.length ? counts[i] ?? 0 : 0
    if (count >= threshold && start < 0) start = i
    if (count < threshold && start >= 0) {
      const last = runs[runs.length - 1]
      if (last && start - last.hi <= 2) {
        runs[runs.length - 1] = { lo: last.lo, hi: i - 1 }
      } else {
        runs.push({ lo: start, hi: i - 1 })
      }
      start = -1
    }
  }
  return runs.map((run) => {
    let peak = 0
    let centre = run.lo
    for (let b = run.lo; b <= run.hi; b++) {
      const value = counts[b] ?? 0
      if (value > peak) {
        peak = value
        centre = b
      }
    }
    return { lo: run.lo, hi: run.hi, centre, peak }
  })
}

const drawMcl = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const C = Plot.COLOR
  const S = Plot.SIZE
  const L = Plot.LINE
  const c = g.ctx
  const compact = Plot.compact(g)
  const n = clamp(Math.round(numberParam(params, 'mcl-n', 120)), 30, 240)
  const steps = clamp(Math.round(numberParam(params, 'mcl-steps', 1)), 0, 8)
  const kidnapped = stringParam(params, 'mcl-kidnap', 'no') === 'yes'
  /* The storyboard is a guided read of the same run, not a second set of
     controls: stepping reveals the layers, so it always responds. */
  const stage = Math.round(clamp(frame.t, 0, 1) * 3)
  const showTrue = stage >= 1
  const showKalman = stage >= 2
  const showMode = stage >= 3
  const injectRate = stringParam(params, 'mcl-inj', '0.08') === '0' ? 0 : 0.08
  const state = replayMcl(n, steps, injectRate, kidnapped)

  const bins = 50
  const binW = corridorMax / bins
  const counts = new Array<number>(bins).fill(0)
  state.particles.forEach((q) => {
    const b = clamp(Math.floor((q.x / corridorMax) * bins), 0, bins - 1)
    counts[b] = (counts[b] ?? 0) + 1
  })
  const maxC = Math.max(4, ...counts)
  const modeBin = counts.indexOf(maxC)
  const mode = (modeBin + 0.5) * binW
  const clusters = clustersOf(counts, maxC)
  const dominant = clusters.find((q) => modeBin >= q.lo && modeBin <= q.hi) ?? clusters[0]
  const modeLo = dominant ? Math.max(dominant.lo * binW, mode - 12) : mode - 6
  const modeHi = dominant ? Math.min((dominant.hi + 1) * binW, mode + 12) : mode + 6

  const gap = Math.abs(mode - state.trueX)
  const mismatch = kidnapped && gap > 10

  const box: Box = { x: 52, y: 42, w: g.w - 70, h: g.h - 100 }
  /* Corridor position is metric while belief is normalised, so the two axes
     scale independently and the frame keeps the full box height. */
  const p = Plot.axes(g, {
    box,
    x: [0, corridorMax],
    y: [0, 1],
    fill: true,
    xTicks: 5,
    yTicks: 3,
    grid: false,
  })
  const frameBox = p.frame
  axisTitle(c, 'corridor position x [m]', frameBox.right, g.h - 2, 'right')
  sideTitle(c, 'relative belief', 12, (frameBox.top + frameBox.bottom) / 2)
  if (!compact) {
    mutedNote(c, 'bars particles · dashed Kalman · ring true pose', frameBox.left, g.h - 2)
  }
  const wallH = 14
  const baseline = frameBox.bottom - wallH
  const spanY = baseline - frameBox.top
  const xOf = p.x
  const yOf = (value: number): number => baseline - value * spanY
  /* The wall eats the bottom strip, so labels project through the same
     shifted y as the marks they name. */
  const pp: Projection = { ...p, y: yOf, invY: (py: number): number => (baseline - py) / spanY }

  const prose = (text: string, color: string): ClaimRun => ({ text, color })
  const readout = (text: string, color: string): ClaimRun => ({
    text,
    color,
    font: Plot.MONO,
    size: S.tick,
    weight: 400,
  })
  const trueText = `${state.trueX.toFixed(0)} m`
  const modeText = `${mode.toFixed(0)} m`
  const claim: ReadonlyArray<ClaimRun> = kidnapped
    ? mismatch
      ? compact
        ? [prose('Kidnap ', C.ink), readout(trueText, C.counter), prose(' · cloud ', C.ink), readout(modeText, C.counter)]
        : [prose('Kidnapped to ', C.ink), readout(trueText, C.counter), prose(' · cloud still at ', C.ink), readout(modeText, C.counter)]
      : compact
        ? [prose('Kidnap ', C.ink), readout(trueText, C.reference), prose(' · cloud covers it', C.ink)]
        : [prose('Kidnapped to ', C.ink), readout(trueText, C.reference), prose(' · cloud already within ', C.ink), readout(`${gap.toFixed(0)} m`, C.ink)]
    : compact
      ? [readout(String(clusters.length), C.ink), prose(' modes · dominant ', C.ink), readout(modeText, C.system)]
      : [readout(String(clusters.length), C.ink), prose(' door hypotheses alive · dominant ', C.ink), readout(modeText, C.system)]
  claimBand(g, claim, mismatch ? C.counter : kidnapped ? C.reference : C.system)

  /* The corridor wall as a solid ink band with real openings at the three
     doors. */
  const wallTop = frameBox.bottom - wallH
  const doorHalf = 9
  c.save()
  c.fillStyle = C.ink
  let cursor = frameBox.left
  doors.forEach((d) => {
    const px = xOf(d)
    c.fillRect(cursor, wallTop, Math.max(0, px - doorHalf - cursor), wallH)
    cursor = px + doorHalf
  })
  c.fillRect(cursor, wallTop, frameBox.right - cursor, wallH)
  /* Door mouths get a hairline sill; the wall opening itself is the mark. */
  c.strokeStyle = C.rule
  c.lineWidth = L.hair
  doors.forEach((d) => {
    const px = xOf(d)
    c.beginPath()
    c.moveTo(px - doorHalf, frameBox.bottom - 0.5)
    c.lineTo(px + doorHalf, frameBox.bottom - 0.5)
    c.stroke()
  })
  c.restore()

  /* True pose: a hairline rule drop line with a hollow teal ring at its head,
     clear of the bars, so the label can live in the top rail. */
  const trueHead = 0.88
  if (showTrue) {
    c.save()
    c.strokeStyle = C.rule
    c.globalAlpha = 0.5
    c.lineWidth = L.hair
    c.beginPath()
    c.moveTo(xOf(state.trueX) + 0.5, wallTop + wallH / 2)
    c.lineTo(xOf(state.trueX) + 0.5, yOf(trueHead))
    c.stroke()
    c.globalAlpha = 1
    c.strokeStyle = C.reference
    c.lineWidth = L.data
    c.beginPath()
    c.arc(xOf(state.trueX), yOf(trueHead), 5.5, 0, Math.PI * 2)
    c.stroke()
    c.restore()
  }

  /* Particle belief as cobalt bars, normalised to the tallest bin. */
  const bw = (frameBox.right - frameBox.left) / bins
  c.save()
  c.fillStyle = C.system
  c.globalAlpha = 0.8
  counts.forEach((count, b) => {
    if (!count) return
    const h = (count / maxC) * spanY * 0.7
    c.fillRect(frameBox.left + b * bw + 1, baseline - h, Math.max(1, bw - 2), h)
  })
  c.restore()

  /* Unimodal Kalman failure curve, dashed vermilion, same normalisation. */
  const sigma = Math.max(2.2, Math.sqrt(state.kfVar))
  if (showKalman) {
  c.save()
  c.strokeStyle = C.counter
  c.lineWidth = L.data
  c.setLineDash([6, 4])
  c.beginPath()
  for (let i = 0; i <= 240; i++) {
    const m = (i / 240) * corridorMax
    const value = Math.exp(-0.5 * Math.pow((m - state.kfMu) / sigma, 2)) * 0.7
    if (!i) c.moveTo(xOf(m), yOf(value))
    else c.lineTo(xOf(m), yOf(value))
  }
  c.stroke()
  c.restore()
  }

  /* True pose: teal hollow ring sitting on the wall. */
  if (showTrue) {
    c.save()
    c.strokeStyle = C.reference
    c.lineWidth = L.data
    c.beginPath()
    c.arc(xOf(state.trueX), wallTop + wallH / 2, 5.5, 0, Math.PI * 2)
    c.stroke()
    c.restore()
  }

  /* Dominant hypothesis: a hairline rule bracket over its support with the
     position named. The bracket is capped at +/-12 m so a broad run stays
     readable. */
  const bracketTop = Math.max(
    frameBox.top + 6,
    baseline - (Math.max(...counts.slice(dominant ? dominant.lo : 0, dominant ? dominant.hi + 1 : 1)) / maxC) * spanY * 0.7 - 9,
  )
  if (showMode) {
    c.save()
    c.strokeStyle = C.rule
    c.lineWidth = L.hair
    c.beginPath()
    c.moveTo(xOf(modeLo), bracketTop + 5)
    c.lineTo(xOf(modeLo), bracketTop)
    c.lineTo(xOf(modeHi), bracketTop)
    c.lineTo(xOf(modeHi), bracketTop + 5)
    c.stroke()
    c.restore()
  }
  const bracketV = (baseline - bracketTop) / spanY

  /* Every mark label goes through one placement pass. Every static text box,
     then every mark, is reserved first, so a label can only land in free
     space. */
  const wallV = (baseline - (wallTop + wallH / 2)) / spanY
  const placeFrame: Frame = { left: frameBox.left, top: frameBox.top, right: frameBox.right, bottom: frameBox.bottom }
  const barRects: Rect[] = []
  counts.forEach((count, b) => {
    if (!count) return
    const h = (count / maxC) * spanY * 0.7
    barRects.push({ left: frameBox.left + b * bw + 1, top: baseline - h, width: Math.max(1, bw - 2), height: h })
  })
  const xTicks = Plot.ticks(0, corridorMax, 5)
  const tickBoxes: Rect[] = xTicks.map((m) =>
    textBox(c, String(m), xOf(m), frameBox.bottom + 9, { align: 'center', baseline: 'top' }),
  )
  const yTicks = Plot.ticks(0, 1, 3)
  const yStep = yTicks.length > 1 ? Math.abs((yTicks[1] ?? 0) - (yTicks[0] ?? 0)) : 1
  const yTickBoxes: Rect[] = yTicks.map((m) =>
    textBox(c, tickText(m, yStep), frameBox.left - 7, p.y(m), { align: 'right' }),
  )
  const sideWidth = partWidth(
    c,
    { text: 'relative belief', font: Plot.SERIF, weight: 600 },
    S.tick,
  )
  const reserved: Rect[] = [
    /* every static text box on the plate */
    { left: 6, top: 5, width: g.w - 12, height: 24 },
    {
      left: 12 - S.tick * 0.6,
      top: (frameBox.top + frameBox.bottom) / 2 - sideWidth / 2,
      width: S.tick * 1.2,
      height: sideWidth,
    },
    textBox(c, 'corridor position x [m]', frameBox.right, g.h - 2, {
      font: Plot.SERIF,
      weight: 600,
      align: 'right',
      baseline: 'bottom',
    }),
    ...tickBoxes,
    ...yTickBoxes,
    /* then the marks */
    { left: frameBox.left, top: wallTop, width: frameBox.right - frameBox.left, height: wallH },
    ...barRects,
  ]
  if (showMode) {
    reserved.push({ left: xOf(modeLo) - 2, top: bracketTop - 4, width: xOf(modeHi) - xOf(modeLo) + 4, height: 14 })
  }
  if (showTrue) {
    reserved.push(
      { left: xOf(state.trueX) - 9, top: yOf(trueHead) - 9, width: 18, height: 18 },
      {
        left: xOf(state.trueX) - 2,
        top: yOf(trueHead),
        width: 4,
        height: wallTop - yOf(trueHead),
      },
    )
  }
  if (showKalman) {
    /* the Kalman curve's upper lobe, so its label goes clear of the stroke */
    reserved.push(
      {
        left: Math.max(frameBox.left, xOf(state.kfMu) - sigma * ((frameBox.right - frameBox.left) / corridorMax)),
        top: yOf(0.7) - 8,
        width: Math.min(
          frameBox.right - frameBox.left,
          2 * sigma * ((frameBox.right - frameBox.left) / corridorMax),
        ),
        height: Math.max(20, yOf(0.3) - yOf(0.7) + 16),
      },
      { left: xOf(state.kfMu) - 5, top: yOf(0.7) - 5, width: 10, height: 10 },
    )
  }
  if (!compact) {
    reserved.push(
      textBox(c, 'bars particles · dashed Kalman · ring true pose', frameBox.left, g.h - 2, {
        font: Plot.SERIF,
        weight: 300,
        baseline: 'bottom',
      }),
    )
  }
  const serif = (text: string): LabelPart => ({ text, font: Plot.SERIF, weight: 600 })
  const mono = (text: string): LabelPart => ({ text, font: Plot.MONO, weight: 400 })
  const named = (
    name: string,
    value: string | null,
    x: number,
    y: number,
    leader: string,
    options: Readonly<{ anchors?: ReadonlyArray<number>; prefer?: Side; gap?: number }> = {},
  ): MarkLabel => ({
    parts: value === null ? [serif(name)] : [serif(`${name} `), mono(value)],
    at: point(x, y),
    color: C.ink,
    leader,
    ...options,
  })
  const labels: MarkLabel[] = [
    ...(showMode
      ? [
          named('mode', `${mode.toFixed(0)} m`, mode, bracketV, C.system, {
            anchors: [modeLo, modeHi],
            prefer: 'above',
          }),
        ]
      : []),
    ...(showTrue
      ? [named('true', compact ? null : `${state.trueX.toFixed(0)} m`, state.trueX, trueHead, C.reference)]
      : []),
    ...(showKalman
      ? [
          named('Kalman', compact ? null : `${state.kfMu.toFixed(0)} m`, state.kfMu, 0.7, C.counter, {
            prefer: 'above',
            gap: 20,
          }),
        ]
      : []),
  ]
  if (!compact) {
    labels.push(
      named('wall', null, 92, wallV, C.ink, {
        anchors: [6, 14, 26, 34, 46, 54, 66, 86, 94],
        prefer: 'above',
      }),
    )
  }
  placeLabels(g, pp, placeFrame, reserved, labels)

  Plot.describe(
    g.canvas,
    `In a three-door corridor, MCL keeps ${clusters.length} hypotheses with its dominant mode at ${mode.toFixed(0)} metres while the Kalman mean sits at ${state.kfMu.toFixed(0)} metres${kidnapped ? `; after kidnapping to ${state.trueX.toFixed(0)} metres the cloud is ${gap.toFixed(0)} metres from the robot` : ''}.`,
    'Corridor wall and doors below a particle belief histogram, true pose ring, dominant-mode bracket, and dashed Kalman estimate.',
  )
}

/* Toy-box alternative: the corridor as a toy station platform. Particles
   are little trains queued along the track, doors are station gates, the
   Kalman belief is a translucent blanket, and the dominant mode is the
   busiest station. Same replay, same seed, same clusters. */
const drawAltMcl = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const c = g.ctx
  const n = clamp(Math.round(numberParam(params, 'mcl-n', 120)), 30, 240)
  const steps = clamp(Math.round(numberParam(params, 'mcl-steps', 1)), 0, 8)
  const kidnapped = stringParam(params, 'mcl-kidnap', 'no') === 'yes'
  const injectRate = stringParam(params, 'mcl-inj', '0.08') === '0' ? 0 : 0.08
  const state = replayMcl(n, steps, injectRate, kidnapped)
  const stage = Math.round(clamp(frame.t, 0, 1) * 3)

  const bins = 50
  const binW = corridorMax / bins
  const counts = new Array<number>(bins).fill(0)
  state.particles.forEach((q) => {
    const b = clamp(Math.floor((q.x / corridorMax) * bins), 0, bins - 1)
    counts[b] = (counts[b] ?? 0) + 1
  })
  const maxC = Math.max(4, ...counts)
  const modeBin = counts.indexOf(maxC)
  const clusters = clustersOf(counts, maxC)
  const dominant = clusters.find((q) => modeBin >= q.lo && modeBin <= q.hi) ?? clusters[0]

  altBackground(g, '#fef9c3', '#dcfce7', {
    seed: 4,
    speckles: 44,
    speckleColor: '#f59e0b',
    maxR: 2,
  })
  titleBlock(g, `Particle belief · ${n} toy trains`, 'Station Platform', {
    accent: TOY.orange,
  })

  const box = { x: 22, y: 86, w: g.w - 44, h: Math.max(120, g.h - 140) }
  const p = makeProject(box, [0, corridorMax], [0, 10])
  toyPanel(g, box.x, box.y, box.w, box.h, 'rgba(255,255,255,0.8)', 14)
  const trackY = p.y(3.2)

  /* Track: two rails and sleepers. */
  c.save()
  c.strokeStyle = TOY.ink
  c.lineWidth = 2.5
  ;[-6, 6].forEach((dy) => {
    c.beginPath()
    c.moveTo(box.x + 10, trackY + dy)
    c.lineTo(box.x + box.w - 10, trackY + dy)
    c.stroke()
  })
  c.lineWidth = 3
  for (let x = box.x + 16; x < box.x + box.w - 12; x += 22) {
    c.beginPath()
    c.moveTo(x, trackY - 10)
    c.lineTo(x, trackY + 10)
    c.stroke()
  }
  c.restore()

  /* Station gates at the three doors. */
  doors.forEach((d, i) => {
    const gx = p.x(d)
    const gw2 = 15
    const gh2 = 34
    c.save()
    c.fillStyle = '#ffffff'
    c.strokeStyle = TOY.ink
    c.lineWidth = 2.5
    rr(g, gx - gw2, trackY - gh2, gw2 * 2, gh2, 6)
    c.fill()
    c.stroke()
    c.fillStyle = [TOY.coral, TOY.sky, TOY.teal][i] ?? TOY.coral
    rr(g, gx - gw2, trackY - gh2, gw2 * 2, 11, 6)
    c.fill()
    c.stroke()
    c.restore()
    sceneText(g, `door ${i + 1}`, gx, trackY - gh2 - 8, {
      size: 12,
      weight: 700,
      align: 'center',
    })
  })

  /* Kalman blanket: one wide translucent smear. */
  if (stage >= 2) {
    const half = Math.min(box.w / 2 - 12, 2 * Math.sqrt(Math.max(1, state.kfVar)) * p.k)
    const kx = p.x(state.kfMu)
    const bx0 = Math.max(box.x + 6, kx - half)
    const bx1 = Math.min(box.x + box.w - 6, kx + half)
    c.save()
    c.globalAlpha = 0.32
    c.fillStyle = TOY.violet
    rr(g, bx0, box.y + 14, Math.max(20, bx1 - bx0), box.h - 42, 14)
    c.fill()
    c.restore()
    sceneText(g, 'Kalman blanket', kx, box.y + 30, {
      size: 12,
      weight: 700,
      align: 'center',
      color: '#6d28d9',
    })
  }

  /* Toy trains for particles, jittered between the rails by index. */
  state.particles.forEach((q, i) => {
    const px = Math.max(box.x + 8, Math.min(box.x + box.w - 8, p.x(q.x)))
    const py = trackY + (((i * 37) % 5) - 2) * 5
    rr(g, px - 6, py - 4, 12, 8, 3)
    c.fillStyle = CANDY[i % CANDY.length] ?? TOY.sky
    c.globalAlpha = 0.9
    c.fill()
    c.globalAlpha = 1
    c.strokeStyle = 'rgba(30,41,59,0.55)'
    c.lineWidth = 1.2
    c.stroke()
  })

  /* The true train. */
  if (stage >= 1) {
    const tx = p.x(state.trueX)
    c.save()
    chunkPath(
      g,
      [
        [tx, trackY - 34],
        [tx, trackY - 14],
      ],
      TOY.amber,
      4,
    )
    rr(g, tx - 13, trackY - 12, 26, 14, 5)
    c.fillStyle = TOY.amber
    c.fill()
    c.strokeStyle = TOY.ink
    c.lineWidth = 2.5
    c.stroke()
    rr(g, tx - 5, trackY - 20, 10, 9, 3)
    c.fillStyle = TOY.coral
    c.fill()
    c.stroke()
    c.restore()
    sceneText(g, 'true train', tx, trackY - 42, {
      size: 12,
      weight: 700,
      align: 'center',
      color: '#b45309',
    })
  }

  /* Busiest-station bracket over the dominant cluster. */
  if (stage >= 3 && dominant) {
    const x0 = p.x(dominant.lo * binW)
    const x1 = p.x((dominant.hi + 1) * binW)
    const by = box.y + box.h - 22
    c.save()
    c.strokeStyle = TOY.green
    c.lineWidth = 4
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(x0, by - 9)
    c.lineTo(x0, by)
    c.lineTo(x1, by)
    c.lineTo(x1, by - 9)
    c.stroke()
    c.restore()
    sceneText(g, 'busiest station', (x0 + x1) / 2, by + 16, {
      size: 12,
      weight: 700,
      align: 'center',
      color: '#15803d',
    })
  }

  sceneText(
    g,
    `step ${steps}/8 · ${kidnapped ? 'kidnapped — trains stranded!' : 'on track'} · ${Math.round(injectRate * 100)}% randomly re-parked`,
    22,
    g.h - 10,
    { size: 12, weight: 600, font: 'mono', color: '#475569' },
  )
}

const mclFigure: FigureSpec = {
  id: 'canvas-mcl',
  title: 'MCL tracks multimodal hypotheses and recovers from kidnapping',
  summary:
    'In a three-door corridor, MCL retains multimodal hypotheses and recovers from kidnapping while a Kalman filter fails.',
  controls: [
    { kind: 'Slider', id: 'mcl-steps', label: 'Step: Move + Sense', min: 0, max: 8, step: 1, value: 1, unit: '' },
    {
      kind: 'Radio',
      name: 'mcl-kidnap',
      label: 'Kidnap robot',
      options: [
        { value: 'no', label: 'No' },
        { value: 'yes', label: 'Yes' },
      ],
    },
    {
      kind: 'Radio',
      name: 'mcl-inj',
      label: 'Random particle injection',
      /* The source defaults to 8%; the host checks the first option. */
      options: [
        { value: '0.08', label: '8% random inject' },
        { value: '0', label: '0% random inject' },
      ],
    },
    { kind: 'Slider', id: 'mcl-n', label: 'Particles n', min: 30, max: 240, step: 30, value: 120, unit: '' },
  ],
  height: (cssWidth) => (cssWidth < 560 ? 300 : 340),
  frames: [
    {
      t: 0,
      caption: 'The bars are the belief: particles spread wherever the evidence is weak.',
    },
    {
      t: 1 / 3,
      caption: 'The ring is the true pose; the cloud chases it one door detection at a time.',
    },
    {
      t: 2 / 3,
      caption: 'The dashed Kalman curve is the same evidence forced into a single Gaussian.',
    },
    {
      t: 1,
      caption: 'The bracket marks the dominant mode, which a single Gaussian mean cannot represent.',
    },
  ],
  draw: drawMcl,
  alt: { title: 'Station Platform — toy trains and gates', draw: drawAltMcl },
}

export const figures02: ReadonlyArray<FigureSpec> = [bananaFigure, mclFigure]

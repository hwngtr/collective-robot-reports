/* Differential drive: two wheel speeds fix one instantaneous centre.

   The plate is a still at a storyboard moment. frame.t chooses how far the
   chassis has driven, so every frame shows the same arc, only longer.
   Chrome is hairline rule; the path and the chassis are data; names are
   serif, numbers mono, and the note is muted serif. */

import {
  altBackground,
  chunkPath,
  makeProject,
  rr,
  sceneText,
  titleBlock,
  toyDot,
  toyPanel,
  TOY,
} from './alt-kernel'
import { Plot, type PlaceEntry, type Projection } from './kernel'
import type { FigureCanvas, FigureParams, FigureSpec, FrameState } from './types'

const MUTED = '#787168'

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value))

const numberParam = (params: FigureParams, key: string, fallback: number): number => {
  const value = params[key]
  return typeof value === 'number' ? value : fallback
}

type Box = Readonly<{ left: number; top: number; width: number; height: number }>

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

/* Same formatting as the axis tick labels, so boxes match what is drawn. */
const fmt = (value: number, step: number): string => {
  if (Math.abs(value) < 1e-9) return '0'
  const digits =
    Math.abs(step) < 1 ? Math.min(3, -Math.floor(Math.log(Math.abs(step)) / Math.LN10)) : 0
  return value.toFixed(digits)
}

/* Tick labels and axis titles belong to the axes, but a placed label can
   still land on them, so their boxes join the avoid list. */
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

/* The strip above the frame carries the claim and a mono readout, both
   right-aligned. Their boxes are obstacles for placed labels too. */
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

/* The bottom-left note shares the axis-title line with the right-aligned
   x title, so it stays short. */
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

const pathBoxes = (
  p: Projection,
  points: ReadonlyArray<Readonly<{ x: number; y: number }>>,
  margin: number,
): ReadonlyArray<Box> => {
  const boxes: Box[] = []
  for (let i = 0; i + 1 < points.length; i += 4) {
    const slice = points.slice(i, i + 5)
    const xs = slice.map((q) => p.x(q.x))
    const ys = slice.map((q) => p.y(q.y))
    const left = Math.min(...xs) - margin
    const top = Math.min(...ys) - margin
    boxes.push({
      left,
      top,
      width: Math.max(...xs) - left + margin,
      height: Math.max(...ys) - top + margin,
    })
  }
  return boxes
}

const draw = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const C = Plot.COLOR
  const L = Plot.LINE
  const c = g.ctx
  const r = 0.05
  const w1 = numberParam(params, 'dd-w1', 4)
  const w2 = numberParam(params, 'dd-w2', 6)
  const l = numberParam(params, 'dd-l', 0.3)
  const T = numberParam(params, 'dd-T', 3)
  const vx = (r * (w1 + w2)) / 2
  const om = (r * (w1 - w2)) / (2 * l)
  const finite = Math.abs(om) > 1e-5
  const D = finite ? vx / om : Infinity

  const start = { x: 0, y: 0, th: 0 }
  const poses = [start]
  let x = 0
  let y = 0
  let th = 0
  for (let i = 0; i < 100; i++) {
    const dt = T / 100
    x += vx * Math.cos(th) * dt
    y += vx * Math.sin(th) * dt
    th += om * dt
    poses.push({ x, y, th })
  }

  const t = clamp01(frame.t)
  const shown = Math.max(2, Math.ceil(poses.length * (0.14 + 0.86 * t)))
  const drawn = poses.slice(0, shown)
  const head = drawn[drawn.length - 1] ?? start
  const elapsed = ((shown - 1) * T) / (poses.length - 1)

  const xs = poses.map((pose) => pose.x)
  const ys = poses.map((pose) => pose.y)
  xs.push(-l, l)
  ys.push(0)

  /* An ICR tens of metres away is visually straight motion: admitting it
     into the domain would shrink the chassis to a dot. */
  const near = finite && Math.abs(D) <= 8
  if (near) {
    ys.push(D)
  }
  let xmin = Math.min(...xs)
  let xmax = Math.max(...xs)
  let ymin = Math.min(...ys)
  let ymax = Math.max(...ys)
  const span = Math.max(1.2, xmax - xmin, ymax - ymin)
  const xmid = (xmin + xmax) / 2
  const ymid = (ymin + ymax) / 2
  /* Pad both sides evenly: the chassis is a mark, not a margin, and must
     stay inside the frame on every frame. */
  xmin = xmid - span / 2 - 0.15
  xmax = xmid + span / 2 + 0.15
  ymin = ymid - span / 2 - 0.35
  ymax = ymid + span / 2 + 0.35
  if (!near) {
    xmin = Math.min(xmin, -0.7)
    xmax = Math.max(xmax, (drawn[drawn.length - 1]?.x ?? 0) + 0.7)
    ymin = Math.min(ymin, -0.8)
    ymax = Math.max(ymax, 0.8)
  }

  const p = Plot.axes(g, {
    box: { x: 52, y: 40, w: g.w - 70, h: g.h - 92 },
    x: [xmin, xmax],
    y: [ymin, ymax],
    xLabel: 'x [m]',
    yLabel: 'y [m]',
    xTicks: 4,
    yTicks: 4,
    grid: false,
  })
  const F = p.frame
  const compact = Plot.compact(g)

  const claim = !finite ? 'straight motion' : Math.abs(D) < 0.15 ? 'spin in place' : 'one ICR holds the arc'
  const readout = compact
    ? finite
      ? `D = ${D.toFixed(2)} m`
      : 'D = \u221e'
    : finite
      ? `D = ${D.toFixed(2)} m \u00b7 t = ${elapsed.toFixed(1)} s`
      : `D = \u221e \u00b7 t = ${elapsed.toFixed(1)} s`

  const avoid: Box[] = [
    ...axisBoxes(g, p, [xmin, xmax], [ymin, ymax], 'x [m]', 'y [m]'),
    ...strip(g, F.right, claim, readout),
  ]
  if (!compact) {
    avoid.push(note(g, 'D = v/\u03c9: radius grows as wheels even out'))
  }

  const line = (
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
    points.forEach((point, index) => {
      if (index) {
        c.lineTo(p.x(point[0]), p.y(point[1]))
      } else {
        c.moveTo(p.x(point[0]), p.y(point[1]))
      }
    })
    c.stroke()
    c.restore()
  }

  /* The arc so far: the one data stroke. */
  line(
    drawn.map((pose): readonly [number, number] => [pose.x, pose.y]),
    C.system,
    L.data,
  )
  avoid.push(...pathBoxes(p, drawn, 4))

  /* The axle ray is a guide: hairline rule, dashed. It runs through both
     wheel contacts and the ICR. */
  if (near) {
    const lo = Math.min(-l, D) - 0.18
    const hi = Math.max(l, D) + 0.18
    line(
      [
        [0, lo],
        [0, hi],
      ],
      C.rule,
      L.hair,
      [6, 4],
    )
  } else {
    line(
      [
        [0, -l - 0.24],
        [0, l + 0.24],
      ],
      C.rule,
      L.hair,
      [6, 4],
    )
  }

  if (near) {
    c.fillStyle = C.counter
    c.beginPath()
    c.arc(p.x(0), p.y(D), 4, 0, Math.PI * 2)
    c.fill()
    avoid.push({ left: p.x(0) - 9, top: p.y(D) - 9, width: 18, height: 18 })
  }

  ;[-l, l].forEach((wy) => {
    c.fillStyle = C.ink
    c.beginPath()
    c.arc(p.x(0), p.y(wy), 3, 0, Math.PI * 2)
    c.fill()
    avoid.push({ left: p.x(0) - 5, top: p.y(wy) - 5, width: 10, height: 10 })
  })

  /* On the decisive frame, show why the arc is a circle: the radius from the
     ICR and the tangent to the path meet at a right angle. */
  const radius = Math.abs(D)
  if (near && t > 0.8 && radius > 0.3) {
    const mid = drawn[Math.floor(drawn.length / 2)] ?? start
    const mx = p.x(mid.x)
    const my = p.y(mid.y)
    const ix = p.x(0)
    const iy = p.y(D)
    const dx = mx - ix
    const dy = my - iy
    const len = Math.hypot(dx, dy) || 1
    const ux = dx / len
    const uy = dy / len
    const tx = -uy
    const ty = ux
    c.save()
    c.strokeStyle = C.rule
    c.lineWidth = L.hair
    c.setLineDash([4, 4])
    c.beginPath()
    c.moveTo(ix, iy)
    c.lineTo(mx, my)
    c.stroke()
    c.setLineDash([])
    c.beginPath()
    c.moveTo(mx - tx * 26, my - ty * 26)
    c.lineTo(mx + tx * 26, my + ty * 26)
    c.stroke()
    const s = 8
    c.beginPath()
    c.moveTo(mx + ux * s, my + uy * s)
    c.lineTo(mx + ux * s + tx * s, my + uy * s + ty * s)
    c.lineTo(mx + tx * s, my + ty * s)
    c.stroke()
    c.restore()
    for (let k = 0; k <= 8; k++) {
      avoid.push({
        left: ix + ((mx - ix) * k) / 8 - 3,
        top: iy + ((my - iy) * k) / 8 - 3,
        width: 6,
        height: 6,
      })
    }
    for (let k = -2; k <= 2; k++) {
      avoid.push({ left: mx + tx * k * 13 - 3, top: my + ty * k * 13 - 3, width: 6, height: 6 })
    }
  }

  /* The chassis: filled body, ink outline at data weight. */
  const robot = (pose: Readonly<{ x: number; y: number; th: number }>): Box => {
    c.save()
    c.translate(p.x(pose.x), p.y(pose.y))
    c.rotate(-pose.th)
    c.fillStyle = C.system
    c.strokeStyle = C.ink
    c.lineWidth = L.data
    c.fillRect(-0.12 * p.k, -0.09 * p.k, 0.24 * p.k, 0.18 * p.k)
    c.strokeRect(-0.12 * p.k, -0.09 * p.k, 0.24 * p.k, 0.18 * p.k)
    c.restore()
    const hw = 0.12 * p.k
    const hh = 0.09 * p.k
    const cos = Math.abs(Math.cos(pose.th))
    const sin = Math.abs(Math.sin(pose.th))
    const ex = hw * cos + hh * sin
    const ey = hw * sin + hh * cos
    return {
      left: p.x(pose.x) - ex - 2,
      top: p.y(pose.y) - ey - 2,
      width: 2 * ex + 4,
      height: 2 * ey + 4,
    }
  }
  avoid.push(robot(head))

  /* Names are serif, placed last so they can dodge every mark and every
     fixed text box above. */
  const entries: PlaceEntry[] = []
  if (near && Math.abs(D) > 0.15) {
    entries.push({
      text: 'ICR',
      at: [0, D],
      color: C.ink,
      size: Plot.SIZE.tick,
      prefer: 'left',
      font: Plot.SERIF,
    })
  }
  Plot.place(g, { project: p, frame: F, avoid, entries })

  Plot.describe(
    g.canvas,
    `Wheel speeds lock the chassis to a circular arc around the ICR; current ICR distance D is ${finite ? `${D.toFixed(2)} metres` : 'infinity'}.`,
    'The blue chassis path, wheel contact points, dashed wheel-axis ray, and instantaneous centre are shown on metric axes.',
  )
}

/* Toy-box alternative: a play-mat racetrack curve. The same integrated
   poses, but the arc is a toy road looped around its centre pin, the robot
   is a chunky toy car, and the wheel speeds are two big gauge bars. */
const drawAltDd = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const c = g.ctx
  const r = 0.05
  const w1 = numberParam(params, 'dd-w1', 4)
  const w2 = numberParam(params, 'dd-w2', 6)
  const l = numberParam(params, 'dd-l', 0.3)
  const T = numberParam(params, 'dd-T', 3)
  const vx = (r * (w1 + w2)) / 2
  const om = (r * (w1 - w2)) / (2 * l)
  const finite = Math.abs(om) > 1e-5
  const D = finite ? vx / om : Infinity

  const poses: Array<readonly [number, number, number]> = [[0, 0, 0]]
  let x = 0
  let y = 0
  let th = 0
  for (let i = 0; i < 100; i++) {
    const dt = T / 100
    x += vx * Math.cos(th) * dt
    y += vx * Math.sin(th) * dt
    th += om * dt
    poses.push([x, y, th])
  }
  const t = clamp01(frame.t)
  const shown = Math.max(2, Math.ceil(poses.length * (0.14 + 0.86 * t)))
  const drawn = poses.slice(0, shown)
  const head = drawn[drawn.length - 1] ?? poses[0] ?? [0, 0, 0]

  altBackground(g, '#fef9c3', '#dbeafe', {
    seed: 3,
    speckles: 60,
    speckleColor: '#f59e0b',
    maxR: 2.2,
  })
  titleBlock(g, 'Wheel speeds · one centre of rotation', 'Toy Garage Curve', {
    accent: TOY.coral,
  })

  const near = finite && Math.abs(D) <= 8
  const xs = poses.map((q) => q[0])
  const ys = poses.map((q) => q[1])
  if (near) ys.push(D)
  const xmin0 = Math.min(...xs, -l)
  const xmax0 = Math.max(...xs, l)
  const ymin0 = Math.min(...ys, -0.2)
  const ymax0 = Math.max(...ys, 0.2)
  const span = Math.max(1.2, xmax0 - xmin0, ymax0 - ymin0) * 1.18
  const cxm = (xmin0 + xmax0) / 2
  const cym = (ymin0 + ymax0) / 2
  const box = { x: 24, y: 78, w: g.w - 48, h: Math.max(120, g.h - 158) }
  const p = makeProject(
    box,
    [cxm - span / 2, cxm + span / 2],
    [cym - span / 2, cym + span / 2],
  )

  /* Play mat, then the full road faintly, then the driven part coral. */
  toyPanel(g, box.x - 6, box.y - 6, box.w + 12, box.h + 12, 'rgba(255,255,255,0.72)', 16)
  c.save()
  c.beginPath()
  c.rect(box.x - 4, box.y - 4, box.w + 8, box.h + 8)
  c.clip()
  const road = poses.map((q) => [p.x(q[0]), p.y(q[1])] as const)
  chunkPath(g, road, '#fda4af', 15, { halo: false, alpha: 0.55 })
  chunkPath(
    g,
    drawn.map((q) => [p.x(q[0]), p.y(q[1])] as const),
    TOY.coral,
    5,
  )

  /* Centre pin with orbit rings at fractions of the turning radius. */
  if (near) {
    const px = p.x(0)
    const py = p.y(D)
    const radiusPx = Math.abs(D) * p.k
    c.save()
    c.strokeStyle = TOY.sky
    c.lineWidth = 2.5
    c.setLineDash([7, 6])
    ;[0.35, 0.6, 0.82, 1].forEach((f) => {
      c.globalAlpha = 0.45 + f * 0.4
      c.beginPath()
      c.arc(px, py, radiusPx * f, 0, Math.PI * 2)
      c.stroke()
    })
    c.restore()
    toyDot(g, px, py, 8, TOY.coral)
    sceneText(g, `centre pin · D = ${D.toFixed(2)} m`, Math.min(px + 12, box.x + box.w - 150), Math.max(box.y + 16, py - 10), {
      size: 13,
      weight: 700,
    })
  } else {
    sceneText(g, '∞ — wheels even: the road runs straight', box.x + 10, box.y + 22, {
      size: 13,
      weight: 700,
      color: TOY.coral,
    })
  }

  /* Toy car at the head pose: chunky body, cabin, four wheel blobs. */
  const hx = p.x(head[0])
  const hy = p.y(head[1])
  c.save()
  c.translate(hx, hy)
  c.rotate(-head[2])
  rr({ ctx: c }, -17, -9.5, 34, 19, 6)
  c.fillStyle = TOY.amber
  c.fill()
  c.strokeStyle = TOY.ink
  c.lineWidth = 2.5
  c.stroke()
  rr({ ctx: c }, -7, -6.5, 14, 13, 4)
  c.fillStyle = TOY.sky
  c.fill()
  c.stroke()
  ;[
    [-11, -10],
    [11, -10],
    [-11, 10],
    [11, 10],
  ].forEach(([wx, wy]) => {
    c.beginPath()
    c.arc(wx ?? 0, wy ?? 0, 4, 0, Math.PI * 2)
    c.fillStyle = TOY.ink
    c.fill()
  })
  c.restore()
  toyDot(g, p.x(0), p.y(0), 5, TOY.green)
  sceneText(g, 'start', p.x(0) + 8, p.y(0) + 18, { size: 12, weight: 700, color: '#15803d' })
  c.restore()

  /* Big gauge bars for the two wheel speeds. */
  const bar = (bx: number, label: string, value: number, color: string): void => {
    const bw = (g.w - 64) / 2
    const by = g.h - 52
    toyPanel(g, bx, by, bw, 42, '#ffffff', 10)
    sceneText(g, `${label}  ${value.toFixed(1)} rad/s`, bx + 12, by + 18, {
      size: 12,
      weight: 700,
      font: 'mono',
    })
    const tx = bx + 12
    const tw = bw - 24
    const ty = by + 28
    rr(g, tx, ty - 5, tw, 10, 5)
    c.fillStyle = '#e2e8f0'
    c.fill()
    const frac = Math.max(0, Math.min(1, (value + 8) / 16))
    rr(g, tx, ty - 5, Math.max(10, tw * frac), 10, 5)
    c.fillStyle = color
    c.fill()
    c.strokeStyle = TOY.ink
    c.lineWidth = 2
    c.stroke()
  }
  bar(24, 'RIGHT WHEEL', w1, TOY.sky)
  bar(24 + (g.w - 64) / 2 + 16, 'LEFT WHEEL', w2, TOY.coral)
}

export const ddFigure: FigureSpec = {
  id: 'canvas-dd',
  title: 'Wheel speeds decide the instantaneous centre of rotation',
  summary:
    'Top view of a differential-drive chassis. The left and right wheel speeds set the turn rate, and the dashed axle line meets the instantaneous centre of rotation at distance D.',
  controls: [
    { kind: 'Slider', id: 'dd-w1', label: 'Right wheel', min: -8, max: 8, step: 0.5, value: 4, unit: ' rad/s' },
    { kind: 'Slider', id: 'dd-w2', label: 'Left wheel', min: -8, max: 8, step: 0.5, value: 6, unit: ' rad/s' },
    { kind: 'Slider', id: 'dd-l', label: 'Half wheelbase l', min: 0.15, max: 0.6, step: 0.01, value: 0.3, unit: ' m' },
    { kind: 'Slider', id: 'dd-T', label: 'Elapsed time T', min: 0.5, max: 6, step: 0.5, value: 3, unit: ' s' },
  ],
  frames: [
    {
      caption:
        'Two wheel speeds set one turn rate, so the chassis leaves its start tangent to the axle.',
      t: 0.15,
    },
    {
      caption:
        'Every pose on the arc keeps the same ICR: the heading turns while the radius holds.',
      t: 0.55,
    },
    {
      caption:
        'The radius meets the path at a right angle, which is the no-slip constraint made visible.',
      t: 1,
    },
  ],
  height: (cssWidth) => Math.max(320, Math.min(440, cssWidth * 0.62)),
  draw,
  alt: { title: 'Toy Garage Curve — play-mat racetrack', draw: drawAltDd },
}

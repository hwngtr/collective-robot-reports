/* Differential drive: two wheel speeds fix one instantaneous centre.

   The plate is a still at a storyboard moment. frame.t chooses how far the
   chassis has driven, so every frame shows the same arc, only longer.
   Chrome is hairline rule; the path and the chassis are data; names are
   serif, numbers mono, and the note is muted serif. */

import { Plot, type PlaceEntry, type Projection } from './kernel'
import type { FigureCanvas, FigureParams, FigureSpec, FrameState } from './types'

const MUTED = '#787168'

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value))

const numberParam = (params: FigureParams, key: string, fallback: number): number => {
  const value = params[key]
  return typeof value === 'number' ? value : fallback
}

const stringParam = (params: FigureParams, key: string, fallback: string): string => {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
}

/* Lecture 4 (p. 22) group presets: left/right wheel speeds in rad/s and the
   duration in seconds. The p.22 wheelbase 0.3 m is the full track, so the
   half-track l used here is 0.15 m. */
const DD_PRESETS: Readonly<Record<string, Readonly<{ left: number; right: number; T: number }>>> = {
  G1: { left: 5, right: 5, T: 2 },
  G2: { left: 4, right: 6, T: 3 },
  G3: { left: 6, right: 3, T: 2 },
  G4: { left: 2, right: -2, T: 1.5 },
  G5: { left: 0, right: 5, T: 2 },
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
  const presetName = stringParam(params, 'dd-preset', 'custom')
  const preset = DD_PRESETS[presetName]
  const w1 = preset ? preset.right : numberParam(params, 'dd-w1', 6)
  const w2 = preset ? preset.left : numberParam(params, 'dd-w2', 4)
  const l = preset ? 0.15 : numberParam(params, 'dd-l', 0.15)
  const T = preset ? preset.T : numberParam(params, 'dd-T', 3)
  /* A preset drives the sliders, not vice versa: while one is active the
     sliders show its values and are disabled, so the plate never displays
     stale numbers the draw is ignoring. */
  const presetActive = preset !== undefined
  const hostEl = g.canvas.closest('figure-view')
  if (hostEl) {
    const syncSlider = (id: string, value: number): void => {
      const input = hostEl.querySelector<HTMLInputElement>(`input[id="${id}"]`)
      if (!input) return
      const text = String(value)
      if (input.value !== text) {
        input.value = text
        /* The host refreshes the numeric readout on input events; a bare
           value set would leave stale numbers beside the synced thumb. */
        input.dispatchEvent(new Event('input', { bubbles: false }))
      }
      input.disabled = presetActive
    }
    syncSlider('dd-w1', w1)
    syncSlider('dd-w2', w2)
    syncSlider('dd-l', l)
    syncSlider('dd-T', T)
  }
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
    flow?: number,
  ): void => {
    c.save()
    c.strokeStyle = color
    c.lineWidth = width
    c.setLineDash(dash ? [...dash] : [])
    c.lineDashOffset = flow ?? 0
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
  if (frame.ambient) {
    line(
      drawn.map((pose): readonly [number, number] => [pose.x, pose.y]),
      C.ink,
      L.data,
      [2, 12],
      -frame.ambient * 42,
    )
  }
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
    c.arc(p.x(0), p.y(D), 4 + (frame.ambient ? Math.sin(frame.ambient * 3) * 1.1 : 0), 0, Math.PI * 2)
    c.fill()
    if (frame.ambient) {
      c.save()
      c.globalAlpha = 0.55
      c.strokeStyle = C.counter
      c.lineWidth = L.hair
      c.beginPath()
      c.arc(p.x(0), p.y(D), 8.5 + Math.sin(frame.ambient * 3) * 1.8, 0, Math.PI * 2)
      c.stroke()
      c.restore()
    }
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

export const ddFigure: FigureSpec = {
  id: 'canvas-dd',
  title: 'Wheel speeds decide the instantaneous centre of rotation',
  summary:
    'Top view of a differential-drive chassis. The left and right wheel speeds set the turn rate, and the dashed axle line meets the instantaneous centre of rotation at distance D.',
  controls: [
    {
      kind: 'Radio',
      name: 'dd-preset',
      label: 'Lecture 4 groups',
      options: [
        { value: 'custom', label: 'Custom (sliders)' },
        { value: 'G2', label: 'G2 · L4 R6 · 3 s' },
        { value: 'G1', label: 'G1 · L5 R5 · 2 s' },
        { value: 'G3', label: 'G3 · L6 R3 · 2 s' },
        { value: 'G4', label: 'G4 · L2 R-2 · 1.5 s' },
        { value: 'G5', label: 'G5 · L0 R5 · 2 s' },
      ],
    },
    { kind: 'Slider', id: 'dd-w1', label: 'Right wheel', min: -8, max: 8, step: 0.5, value: 6, unit: ' rad/s' },
    { kind: 'Slider', id: 'dd-w2', label: 'Left wheel', min: -8, max: 8, step: 0.5, value: 4, unit: ' rad/s' },
    { kind: 'Slider', id: 'dd-l', label: 'Half wheelbase l', min: 0.15, max: 0.6, step: 0.01, value: 0.15, unit: ' m' },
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
}

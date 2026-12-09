/* Compact function plots that sit beside the formula they draw.

   Each one is an ordinary figure with no controls, so it borrows the host's
   sizing, DPR handling and accessibility. The shared renderer keeps the two
   voices of the type system: serif for names, mono for numbers, and one
   hairline chrome against a data-weight curve. No gridlines, no legend. */

import { Plot } from './kernel'
import type { FigureCanvas, FigureSpec } from './types'

type Curve = Readonly<{
  f: (x: number) => number
  color: string
  label?: string
  /* Where the direct label sits along x. Defaults to 78% of the domain. */
  labelAt?: number
  dash?: ReadonlyArray<number>
}>

type Mark = Readonly<{ x: number; label: string; color?: string }>

type FunctionPlot = Readonly<{
  domain: readonly [number, number]
  yDomain?: readonly [number, number]
  curves: ReadonlyArray<Curve>
  marks?: ReadonlyArray<Mark>
  xSymbol: string
  ySymbol: string
}>

const fmt = (value: number): string => {
  if (Math.abs(value) >= 10) return value.toFixed(0)
  const rounded = Math.round(value * 100) / 100
  return String(rounded)
}

const drawFunction = (
  g: FigureCanvas,
  spec: FunctionPlot,
  frame?: Readonly<{ ambient?: number }>,
): void => {
  const ctx = g.ctx
  const left = 46
  const right = 18
  const top = 26
  const bottom = 40
  const w = Math.max(60, g.w - left - right)
  const h = Math.max(40, g.h - top - bottom)
  const [x0, x1] = spec.domain
  const span = x1 - x0 || 1

  let ymin = spec.yDomain ? spec.yDomain[0] : Infinity
  let ymax = spec.yDomain ? spec.yDomain[1] : -Infinity
  if (!spec.yDomain) {
    for (let i = 0; i <= 160; i++) {
      const x = x0 + span * (i / 160)
      spec.curves.forEach((curve) => {
        const y = curve.f(x)
        if (Number.isFinite(y)) {
          ymin = Math.min(ymin, y)
          ymax = Math.max(ymax, y)
        }
      })
    }
    const pad = (ymax - ymin) * 0.12 || 0.1
    ymin -= pad
    ymax += pad
  }
  const ySpan = ymax - ymin || 1
  const sx = (x: number): number => left + ((x - x0) / span) * w
  const sy = (y: number): number => top + (1 - (y - ymin) / ySpan) * h

  /* Zero line, when zero is inside the window. */
  if (ymin < 0 && ymax > 0) {
    ctx.strokeStyle = Plot.COLOR.rule
    ctx.lineWidth = Plot.LINE.hair
    ctx.beginPath()
    ctx.moveTo(left, sy(0))
    ctx.lineTo(left + w, sy(0))
    ctx.stroke()
  }

  /* Axes: one hairline baseline and one left stub, no frame. */
  ctx.strokeStyle = Plot.COLOR.rule
  ctx.lineWidth = Plot.LINE.hair
  ctx.beginPath()
  ctx.moveTo(left, top + h)
  ctx.lineTo(left + w, top + h)
  ctx.moveTo(left, top)
  ctx.lineTo(left, top + h)
  ctx.stroke()

  /* x ticks: ends plus the middle when there is room. */
  const xTicks = w < 240 ? [x0, x1] : [x0, x0 + span / 2, x1]
  xTicks.forEach((value) => {
    ctx.strokeStyle = Plot.COLOR.rule
    ctx.beginPath()
    ctx.moveTo(sx(value), top + h)
    ctx.lineTo(sx(value), top + h + 3)
    ctx.stroke()
    const align = value === x0 ? 'left' : value === x1 ? 'right' : 'center'
    Plot.text(ctx, fmt(value), sx(value), top + h + 8, {
      size: Plot.SIZE.tick,
      color: Plot.COLOR.tick,
      align,
      baseline: 'top',
      font: Plot.MONO,
    })
  })

  /* y ticks: the endpoints of the window. */
  ;[ymin, ymax].forEach((value) => {
    ctx.strokeStyle = Plot.COLOR.rule
    ctx.beginPath()
    ctx.moveTo(left - 3, sy(value))
    ctx.lineTo(left, sy(value))
    ctx.stroke()
    Plot.text(ctx, fmt(value), left - 6, sy(value), {
      size: Plot.SIZE.tick,
      color: Plot.COLOR.tick,
      align: 'right',
      baseline: 'middle',
      font: Plot.MONO,
    })
  })

  /* Axis symbols: x at the right end under the ticks, y above the stub. */
  Plot.text(ctx, spec.xSymbol, left + w, top + h + 24, {
    size: Plot.SIZE.tick,
    weight: 300,
    color: Plot.COLOR.tick,
    align: 'right',
    baseline: 'top',
    font: Plot.SERIF,
  })
  Plot.text(ctx, spec.ySymbol, left, top - 8, {
    size: Plot.SIZE.tick,
    weight: 300,
    color: Plot.COLOR.tick,
    align: 'left',
    baseline: 'bottom',
    font: Plot.SERIF,
  })

  ctx.save()
  ctx.beginPath()
  ctx.rect(left, top, w, h)
  ctx.clip()

  spec.curves.forEach((curve) => {
    ctx.strokeStyle = curve.color
    ctx.lineWidth = Plot.LINE.data
    const ambient = frame?.ambient ?? 0
    ctx.setLineDash(curve.dash ? [...curve.dash] : ambient > 0 ? [7, 6] : [])
    ctx.lineDashOffset = -ambient * 30
    ctx.beginPath()
    let pen = false
    for (let i = 0; i <= 240; i++) {
      const x = x0 + span * (i / 240)
      const y = curve.f(x)
      if (!Number.isFinite(y)) {
        pen = false
        continue
      }
      const px = sx(x)
      const py = sy(y)
      if (!pen) {
        ctx.moveTo(px, py)
        pen = true
      } else {
        ctx.lineTo(px, py)
      }
    }
    ctx.stroke()
    ctx.setLineDash([])

    if (curve.label) {
      const at = curve.labelAt ?? x0 + span * 0.78
      const y = curve.f(at)
      if (Number.isFinite(y)) {
        const syY = sy(y)
        const above = syY - top > 19
        ctx.save()
        ctx.font = '600 ' + Plot.SIZE.tick + 'px ' + Plot.SERIF
        const width = ctx.measureText(curve.label).width
        ctx.restore()
        const lx = Math.max(left + width / 2 + 4, Math.min(left + w - width / 2 - 4, sx(at)))
        const ly = above ? Math.max(syY - 7, top + 14) : Math.min(syY + 14, top + h - 14)
        Plot.text(ctx, curve.label, lx, ly, {
          size: Plot.SIZE.tick,
          weight: 600,
          color: curve.color,
          align: 'center',
          baseline: above ? 'bottom' : 'top',
          font: Plot.SERIF,
        })
      }
    }
  })

  const first = spec.curves[0]
  ;(spec.marks ?? []).forEach((mark) => {
    if (!first) return
    const y = first.f(mark.x)
    if (!Number.isFinite(y)) return
    const px = sx(mark.x)
    const py = sy(y)
    ctx.fillStyle = mark.color ?? first.color
    ctx.beginPath()
    ctx.arc(px, py, 3, 0, Math.PI * 2)
    ctx.fill()

    const above = py - top > 20
    ctx.font = '600 ' + Plot.SIZE.tick + 'px ' + Plot.SERIF
    const width = ctx.measureText(mark.label).width
    const tx = Math.max(left + width / 2 + 4, Math.min(left + w - width / 2 - 4, px))
    const ty = above ? Math.max(py - 8, top + 14) : Math.min(py + 10, top + h - 14)
    Plot.text(ctx, mark.label, tx, ty, {
      size: Plot.SIZE.tick,
      weight: 600,
      color: Plot.COLOR.ink,
      align: 'center',
      baseline: above ? 'bottom' : 'top',
      font: Plot.SERIF,
    })
  })

  ctx.restore()
}

const plot = (
  id: string,
  title: string,
  summary: string,
  spec: FunctionPlot,
): FigureSpec => ({
  id,
  title,
  summary,
  controls: [],
  height: () => 176,
  draw: (g, _params, frame) => drawFunction(g, spec, frame),
})

const sinPi = (s: number): number => Math.sin(Math.PI * s)

export const formulaFigures: ReadonlyArray<FigureSpec> = [
  plot(
    'formula-wheel-speeds',
    'Wheel speeds against turn rate',
    'Left and right wheel speeds, normalized by forward speed, against the normalized turn rate.',
    {
      domain: [-1, 1],
      yDomain: [-0.2, 1.8],
      curves: [
        { f: (x) => 1 + x, color: Plot.COLOR.system, label: 'right', labelAt: 0.62 },
        { f: (x) => 1 - x, color: Plot.COLOR.counter, label: 'left', labelAt: -0.62 },
      ],
      marks: [{ x: 0, label: 'v', color: Plot.COLOR.ink }],
      xSymbol: 'ω l / v',
      ySymbol: 'v_wheel / v',
    },
  ),
  plot(
    'formula-repulsion',
    'The repulsive potential',
    'Normalized repulsive potential against normalized distance: it vanishes at the influence radius and grows without bound at contact.',
    {
      domain: [0.3, 1],
      yDomain: [0, 6],
      curves: [{ f: (u) => (1 / u - 1) ** 2, color: Plot.COLOR.counter, label: 'U / U₀', labelAt: 0.5 }],
      marks: [{ x: 1, label: 'ρ = ρ₀' }],
      xSymbol: 'ρ / ρ₀',
      ySymbol: 'U / U₀',
    },
  ),
  plot(
    'formula-gaussian',
    'The Gaussian belief',
    'Standard normal density with the one- and two-sigma intervals marked.',
    {
      domain: [-3, 3],
      yDomain: [0, 0.42],
      curves: [
        {
          f: (z) => Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI),
          color: Plot.COLOR.system,
          label: 'p(z)',
          labelAt: -1.6,
        },
      ],
      marks: [
        { x: 1, label: '1σ · 68%' },
        { x: 2, label: '2σ · 95%' },
      ],
      xSymbol: 'z = (x − μ) / σ',
      ySymbol: 'density',
    },
  ),
  plot(
    'formula-arc',
    'The arc shortens with turn rate',
    'The x displacement of one odometry step, normalized by its straight-line value, against the turn angle of the step.',
    {
      domain: [-3, 3],
      yDomain: [-0.3, 1.1],
      curves: [
        {
          f: (w) => (Math.abs(w) < 1e-9 ? 1 : Math.sin(w) / w),
          color: Plot.COLOR.system,
          label: 'x′ / vΔt',
          labelAt: -2.1,
        },
      ],
      marks: [{ x: 0, label: 'straight-line limit' }],
      xSymbol: 'ω Δt',
      ySymbol: 'Δx / v Δt',
    },
  ),
  plot(
    'formula-feedback',
    'Positive feedback probability',
    'The feedback probability against the occupied fraction for two coupling strengths, with the half line that separates growth from decay.',
    {
      domain: [0, 1],
      yDomain: [0, 1.5],
      curves: [
        { f: (s) => 1.0 * sinPi(s), color: Plot.COLOR.system, label: 'Φ = 1.0', labelAt: 0.63 },
        { f: (s) => 0.75 * sinPi(s), color: Plot.COLOR.reference, label: 'Φ = 0.75', labelAt: 0.7 },
        {
          f: () => 0.5,
          color: Plot.COLOR.counter,
          label: '½',
          labelAt: 0.04,
          dash: [3, 3],
        },
      ],
      xSymbol: 's',
      ySymbol: 'P_FB',
    },
  ),
  plot(
    'formula-drift',
    'Drift and its fixed points',
    'The drift of the occupied fraction at Φ = 1.0: filled marks are stable equilibria, the hollow mark is the unstable middle.',
    {
      domain: [0, 1],
      yDomain: [-0.55, 0.55],
      curves: [
        {
          f: (s) => 4 * (1.0 * sinPi(s) - 0.5) * (s - 0.5),
          color: Plot.COLOR.system,
          label: 'Δs',
          labelAt: 0.32,
        },
      ],
      marks: [
        { x: 0.167, label: 'stable' },
        { x: 0.5, label: 'unstable', color: Plot.COLOR.counter },
        { x: 0.833, label: 'stable' },
      ],
      xSymbol: 's',
      ySymbol: 'N Δs',
    },
  ),
  plot(
    'formula-wait',
    'Waiting time against perception',
    'The waiting time, normalized by its maximum, against sensed intensity normalized by the scale where the wait halves.',
    {
      domain: [0, 3],
      yDomain: [0, 1.05],
      curves: [
        { f: (u) => (u * u) / (u * u + 1), color: Plot.COLOR.system, label: 'w / w_max' },
      ],
      marks: [{ x: 1, label: 'half of w_max' }],
      xSymbol: 'P / √c',
      ySymbol: 'w / w_max',
    },
  ),
  plot(
    'formula-exit',
    'The decaying exit rate',
    'The exit rate, normalized by its empty-shelter value, against occupancy normalized by capacity, for Hill exponent two.',
    {
      domain: [0, 2],
      yDomain: [0, 1.05],
      curves: [{ f: (u) => 1 / (1 + u * u), color: Plot.COLOR.system, label: 'Q / θ' }],
      marks: [{ x: 1, label: 'half of θ' }],
      xSymbol: '(x + βr) / S',
      ySymbol: 'Q / θ',
    },
  ),
]

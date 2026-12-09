import { Plot } from './kernel'
import type { Frame, PlaceEntry, Projection } from './kernel'
import type { FigureCanvas, FigureControl, FigureParams, FigureSpec, FrameState } from './types'

/* Ports of the four canvases in "Finite Waiting Times Turn Blind Collisions
   Into Adaptive Swarms and Bio-Hybrid Control". The source page runs its
   simulations on requestAnimationFrame; a FigureSpec draw is stateless, so
   every draw replays the source's update rules for a fixed horizon with a
   seeded LCG instead of Math.random. Same equations, same constants.

   Each figure is now a storyboard: frames are stills at fixed moments of the
   same replay, and frame.t picks the moment. Nothing moves under the labels,
   so every text box can be placed once per frame against every mark.

   Ink is two-tier: chrome (axes, ticks, guides, stubs) is a hairline in
   Plot.COLOR.rule; data strokes are at least 2px. Labels and claims are
   serif 600 in near-black ink, numbers are mono, and notes are light serif. */

const numberParam = (params: FigureParams, key: string, fallback: number): number => {
  const value = params[key]
  return typeof value === 'number' ? value : fallback
}

const stringParam = (params: FigureParams, key: string, fallback: string): string => {
  const value = params[key]
  return typeof value === 'string' ? value : fallback
}

const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value))

const TAU = Math.PI * 2

type Point = readonly [number, number]

const point = (x: number, y: number): Point => [x, y]

const polyline = (
  g: FigureCanvas,
  points: ReadonlyArray<Point>,
  color: string,
  width: number,
  dash: ReadonlyArray<number> = [],
): void => {
  const c = g.ctx
  c.save()
  c.strokeStyle = color
  c.lineWidth = width
  c.setLineDash([...dash])
  c.beginPath()
  points.forEach(([x, y], index) => {
    if (index === 0) c.moveTo(x, y)
    else c.lineTo(x, y)
  })
  c.stroke()
  c.restore()
}

type LabelBox = Readonly<{ left: number; top: number; width: number; height: number }>

const dotBox = (x: number, y: number, radius: number): LabelBox => ({
  left: x - radius,
  top: y - radius,
  width: radius * 2,
  height: radius * 2,
})

/* The box a 12px row occupies: Plot.text's default baseline is the middle. */
const rowBox = (left: number, y: number, width: number, size: number): LabelBox => ({
  left,
  top: y - size * 0.625,
  width,
  height: size * 1.25,
})

/* Small segment boxes along a drawn polyline, so placed labels can avoid the
   data stroke itself and not only the dots. */
const strokeAvoid = (points: ReadonlyArray<Point>, pad: number = 2): LabelBox[] => {
  const out: LabelBox[] = []
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1]
    const b = points[index]
    if (!a || !b) continue
    out.push({
      left: Math.min(a[0], b[0]) - pad,
      top: Math.min(a[1], b[1]) - pad,
      width: Math.abs(a[0] - b[0]) + pad * 2,
      height: Math.abs(a[1] - b[1]) + pad * 2,
    })
  }
  return out
}

const textWidth = (
  g: FigureCanvas,
  text: string,
  size: number,
  weight: number,
  font: string = Plot.FONT,
): number => {
  const c = g.ctx
  c.save()
  c.font = `${weight} ${Math.max(Plot.SIZE.min, size)}px ${font}`
  const width = c.measureText(text).width
  c.restore()
  return width
}

/* Editorial type: serif for labels and notes, monospace for numeric readouts.
   A label is a row of segments so a name can be serif while its value is mono. */
type TypeSegment = Readonly<{ text: string; font: string; weight: number }>

const serif = (text: string): TypeSegment => ({ text, font: Plot.SERIF, weight: 600 })
const mono = (text: string): TypeSegment => ({ text, font: Plot.MONO, weight: 500 })
const soft = (text: string): TypeSegment => ({ text, font: Plot.SERIF, weight: 300 })

const NOTE_COLOR = '#787168'

const measureSegments = (
  g: FigureCanvas,
  segments: ReadonlyArray<TypeSegment>,
  size: number,
): number => {
  const c = g.ctx
  c.save()
  let width = 0
  for (const segment of segments) {
    c.font = `${segment.weight} ${size}px ${segment.font}`
    width += c.measureText(segment.text).width
  }
  c.restore()
  return width
}

const drawSegments = (
  g: FigureCanvas,
  segments: ReadonlyArray<TypeSegment>,
  x: number,
  y: number,
  size: number,
  color: string,
): void => {
  let cursor = x
  for (const segment of segments) {
    cursor += Plot.text(g.ctx, segment.text, cursor, y, {
      size,
      weight: segment.weight,
      color,
      font: segment.font,
    })
  }
}

/* One plate for every axes figure: the box leaves 52px for y tick labels and
   the y title, 44px above for the claim band, and the rest below for x ticks
   and the x title. `fill` scales the two axes independently, since time,
   β and counts carry different units. */
const axesPlate = (
  g: FigureCanvas,
  x: readonly [number, number],
  y: readonly [number, number],
  xLabel: string,
  yLabel: string,
): Projection =>
  Plot.axes(g, {
    box: { x: 52, y: 44, w: g.w - 70, h: g.h - 96 },
    x,
    y,
    xLabel,
    yLabel,
    xTicks: 4,
    yTicks: 4,
    fill: true,
    grid: false,
  })

/* The claim row sits above the frame and right-aligned to it, so it can never
   cover the data it talks about. Row y is shared by all four figures. */
const CLAIM_Y = 30

const claimRow = (
  g: FigureCanvas,
  segments: ReadonlyArray<TypeSegment>,
  right: number,
  y: number,
): LabelBox => {
  const size = Plot.SIZE.tick
  const width = measureSegments(g, segments, size)
  const left = Math.max(4, right - width)
  drawSegments(g, segments, left, y, size, Plot.COLOR.ink)
  return rowBox(left, y, width, size)
}

const claimBand = (
  g: FigureCanvas,
  p: Projection,
  segments: ReadonlyArray<TypeSegment>,
): LabelBox => claimRow(g, segments, p.frame.right, CLAIM_Y)

/* A series label at the right end of a trace. The anchor is pulled back by
   half the text width so the centred above/below slot still fits inside the
   frame, and the caller picks the side with room (away from the other trace). */
const endEntry = (
  g: FigureCanvas,
  p: Projection,
  text: string,
  font: string,
  value: number,
  xEnd: number,
  color: string,
  prefer: 'above' | 'below',
): PlaceEntry => {
  const half = textWidth(g, text, Plot.SIZE.tick, 600, font) / 2
  /* The x axis may carry its own scale (fill), so convert the text width with
     the measured x scale rather than the uniform k. */
  const sx = p.x(1) - p.x(0)
  /* Nudge the anchor just far enough from the axis that the 12px label and
     its 8px offset fit on the chosen side; the shift is sub-pixel. */
  const room = 8 + Plot.SIZE.tick * 1.25 + 2
  const y =
    prefer === 'below'
      ? Math.max(value, p.invY(p.frame.bottom - room))
      : Math.min(value, p.invY(p.frame.top + room))
  return { text, font, at: [xEnd - (half + 2) / sx, y], color, prefer, size: Plot.SIZE.tick }
}

/* Which side of a trace has room for its label: above unless the mark is close
   to the top of the frame. */
const sideFor = (p: Projection, value: number): 'above' | 'below' =>
  p.y(value) - 25 >= p.frame.top + 2 ? 'above' : 'below'

/* Plot.place falls back to a clamped box when every slot is taken, which can
   drop a label on a mark. Run the same slot search first and hand Plot.place
   only the labels that fit, so an unplaceable label is skipped, never stacked. */
const placeable = (
  g: FigureCanvas,
  p: Projection,
  entries: ReadonlyArray<PlaceEntry>,
  avoid: ReadonlyArray<LabelBox>,
  frame: Frame,
): PlaceEntry[] => {
  const gap = 4
  const reserved = avoid.slice()
  const placed: LabelBox[] = []
  const kept: PlaceEntry[] = []
  const hits = (box: LabelBox): boolean =>
    reserved.concat(placed).some(
      (b) =>
        box.left < b.left + b.width + gap &&
        b.left < box.left + box.width + gap &&
        box.top < b.top + b.height + gap &&
        b.top < box.top + box.height + gap,
    )
  for (const entry of entries) {
    const size = Math.max(Plot.SIZE.min, entry.size ?? Plot.SIZE.label)
    const tw = textWidth(g, entry.text, size, 600, entry.font ?? Plot.FONT)
    const th = size * 1.25
    const px = p.x(entry.at[0])
    const py = p.y(entry.at[1])
    const sides = [entry.prefer ?? 'right', 'right', 'above', 'below', 'left']
    let chosen: LabelBox | undefined = undefined
    for (const side of sides) {
      const box: LabelBox =
        side === 'right'
          ? { left: px + 8, top: py - th / 2, width: tw, height: th }
          : side === 'left'
            ? { left: px - 8 - tw, top: py - th / 2, width: tw, height: th }
            : side === 'above'
              ? { left: px - tw / 2, top: py - 8 - th, width: tw, height: th }
              : { left: px - tw / 2, top: py + 8, width: tw, height: th }
      const inside =
        box.left >= frame.left + 2 &&
        box.left + box.width <= frame.right - 2 &&
        box.top >= frame.top + 2 &&
        box.top + box.height <= frame.bottom - 2
      if (inside && !hits(box)) {
        chosen = box
        break
      }
    }
    if (chosen) {
      kept.push(entry)
      placed.push(chosen)
    }
  }
  return kept
}

/* Identity projection in CSS pixels: lets Plot.place work on an arena whose
   coordinates are already measured canvas positions. */
const pixelProjection = (g: FigureCanvas): Projection =>
  Plot.fit(g, {
    box: { x: 0, y: 0, w: g.w, h: g.h },
    x: [0, g.w],
    y: [0, g.h],
    yUp: false,
  })

/* ---- BEECLUST arena ------------------------------------------------------ */

type LampIntensity = Readonly<{ left: number; right: number }>

const P2_LIGHT: LampIntensity = { left: 1, right: 0.45 }

/* Lamp phases exactly as the source's lampPhases table. */
const LAMP_PHASES: Readonly<Record<string, LampIntensity>> = {
  '1': { left: 0, right: 0.45 },
  '2': P2_LIGHT,
  '3': { left: 0.45, right: 1 },
  '4': { left: 0.45, right: 0 },
}

const lightFor = (phase: string): LampIntensity => LAMP_PHASES[phase] ?? P2_LIGHT

type Lamps = Readonly<{ left: Readonly<{ x: number; y: number }>; right: Readonly<{ x: number; y: number }> }>

const lampPositions = (w: number, h: number): Lamps => ({
  left: { x: w * 0.27, y: h * 0.48 },
  right: { x: w * 0.73, y: h * 0.48 },
})

/* Light falls off over a few tens of the 150 x 100 model units; at this
   width the dashed wait radius is the point where the wait halves. */
const LIGHT_SIGMA = 20

const lightAt = (x: number, y: number, w: number, h: number, light: LampIntensity): number => {
  const lamps = lampPositions(w, h)
  const dLeft = Math.hypot(x - lamps.left.x, y - lamps.left.y)
  const dRight = Math.hypot(x - lamps.right.x, y - lamps.right.y)
  const sigma = LIGHT_SIGMA
  const left = light.left * Math.exp(-(dLeft * dLeft) / (2 * sigma * sigma))
  const right = light.right * Math.exp(-(dRight * dRight) / (2 * sigma * sigma))
  return Math.min(1, left + right)
}

/* The source's own LCG (seed 42 + N), reused for every random choice so a
   redraw at the same controls lands on the same frame. */
const seededRandom = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

type Bee = { x: number; y: number; angle: number; wait: number; cool: number }

type BeeSample = Readonly<{ left: number; right: number; phase: string; tick: number }>

type BeeRun = Readonly<{ robots: ReadonlyArray<Bee>; history: ReadonlyArray<BeeSample> }>

/* The source caps its history at 220 ticks, so 220 is also the storyboard's
   horizon: a frame is the arena after `ticks` updates, ticks in [0, 220]. */
const BEE_TICKS = 220

/* The model arena, in the source's own units. Robots, speeds, collision radii
   and lamp falloff are all defined here, so the simulation must run here too;
   the plate scales the result to its pixels instead of diluting the swarm. */
const BEE_W = 150
const BEE_H = 100

const simulateBees = (
  w: number,
  h: number,
  n: number,
  wmax: number,
  phase: string,
  ticks: number = BEE_TICKS,
  flipAt?: number,
  fromPhase?: string,
): BeeRun => {
  /* An optional mid-run lamp flip: robots keep their state and adapt to the
     new phase instead of the run restarting. When flipAt is set, the run
     starts under fromPhase and switches to phase at that tick. */
  let light = lightFor(flipAt === undefined ? phase : (fromPhase ?? phase))
  let phaseName = flipAt === undefined ? phase : (fromPhase ?? phase)
  const random = seededRandom(42 + n)
  const robots: Bee[] = []
  /* Uniform random start: discovery and collision nucleation are the
     phenomena under study, so they must not be pre-baked into the seed. */
  for (let i = 0; i < n; i++) {
    robots.push({
      x: 14 + random() * (w - 28),
      y: 14 + random() * (h - 28),
      angle: random() * Math.PI * 2,
      wait: 0,
      cool: 0,
    })
  }
  const countWaiting = (side: 'left' | 'right'): number =>
    robots.filter((bee) => bee.wait > 0 && (side === 'left' ? bee.x < w / 2 : bee.x >= w / 2)).length
  const history: BeeSample[] = [
    { left: countWaiting('left'), right: countWaiting('right'), phase: phaseName, tick: 0 },
  ]
  const speed = 2.6
  const collisionRadius = 7.5 * 2.15
  /* The lecture's scaling constant c: it leaves c free, describing only the
     shape. At 0.5 the two lamps separate within one 220-tick run and the
     cluster still turns over. */
  const waitConstant = 0.5
  for (let tick = 0; tick < ticks; tick++) {
    if (flipAt !== undefined && tick === flipAt) {
      light = lightFor(phase)
      phaseName = phase
    }
    for (const bee of robots) {
      if (bee.cool > 0) bee.cool--
      if (bee.wait > 0) {
        bee.wait--
        if (bee.wait === 0) {
          bee.angle += Math.PI + (random() - 0.5) * 0.9
          bee.cool = 14
        }
        continue
      }
      bee.angle += (random() - 0.5) * 0.16
      bee.x += Math.cos(bee.angle) * speed
      bee.y += Math.sin(bee.angle) * speed
      if (bee.x < 14 || bee.x > w - 14) {
        bee.angle = Math.PI - bee.angle
        bee.x = clamp(bee.x, 14, w - 14)
      }
      if (bee.y < 14 || bee.y > h - 14) {
        bee.angle = -bee.angle
        bee.y = clamp(bee.y, 14, h - 14)
      }
    }
    robots.forEach((bee, index) => {
      if (bee.wait > 0 || bee.cool > 0) return
      const collided = robots.some(
        (other, otherIndex) =>
          otherIndex !== index && Math.hypot(bee.x - other.x, bee.y - other.y) < collisionRadius,
      )
      if (collided) {
        const p = lightAt(bee.x, bee.y, w, h, light)
        bee.wait = Math.max(4, Math.round(wmax * ((p * p) / (p * p + waitConstant))))
      }
    })
    history.push({ left: countWaiting('left'), right: countWaiting('right'), phase: phaseName, tick: tick + 1 })
    if (history.length > 220) history.shift()
  }
  return { robots, history }
}

/* ---- BEECLUST arena ------------------------------------------------------ */

const drawBeeArena = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const C = Plot.COLOR
  const S = Plot.SIZE
  const L = Plot.LINE
  const c = g.ctx
  const n = numberParam(params, 'bee-n', 20)
  const wmax = numberParam(params, 'bee-wmax', 45)
  const phase = stringParam(params, 'lamp-phase', '2')
  const compact = Plot.compact(g)

  /* The arena is a scaled view of the 150 x 100 model world: the bees run in
     model units, and only their drawn positions know about the plate, so the
     canvas margins stay free for the claim, labels and scale bar. */
  const margin = 14
  const arena = { x: margin, y: 40, w: g.w - margin * 2, h: g.h - 76 }
  const ticks = Math.round(clamp(frame.t, 0, 1) * BEE_TICKS)
  /* Lamp flips story a relocation from the P2 default: P3/P4 runs start in
     P2 and flip at mid-run. Labels and the wait ring must show the lamp the
     robots are actually sensing at this tick, not the final phase. */
  const flipAt = phase === '3' || phase === '4' ? Math.floor(BEE_TICKS / 2) : undefined
  const activeLight = lightFor(flipAt !== undefined && ticks < flipAt ? '2' : phase)
  const { robots } = simulateBees(
    BEE_W, BEE_H, n, wmax, phase, ticks,
    flipAt,
    flipAt === undefined ? undefined : '2',
  )
  const sx = arena.w / BEE_W
  const sy = arena.h / BEE_H
  const local = lampPositions(arena.w, arena.h)
  const lamps = {
    left: { x: arena.x + local.left.x, y: arena.y + local.left.y },
    right: { x: arena.x + local.right.x, y: arena.y + local.right.y },
  }

  Plot.describe(
    g.canvas,
    `${robots.length} BEECLUST robots cluster under the brightest lamp and relocate when the lamps flip.`,
    'Arena with lamp intensities, a named waiting radius, moving robots as solid circles and waiting robots as dashed rings.',
  )

  c.fillStyle = C.paper
  c.fillRect(0, 0, g.w, g.h)

  const claimSegments = compact
    ? [serif('Finite waits keep it adaptive.')]
    : [serif('Finite waits keep the cluster adaptive.')]
  const claimWidth = measureSegments(g, claimSegments, S.tick)
  drawSegments(g, claimSegments, margin, 14, S.tick, C.ink)
  const claimBox = rowBox(margin, 14, claimWidth, S.tick)

  const tickSegments = [mono(`tick ${ticks}`)]
  const tickWidth = measureSegments(g, tickSegments, S.tick)
  const tickLeft = g.w - margin - tickWidth
  if (tickLeft > claimBox.left + claimBox.width + 12) {
    drawSegments(g, tickSegments, tickLeft, 14, S.tick, C.ink)
  }

  const lampLabel = (
    position: Readonly<{ x: number; y: number }>,
    intensity: number,
    name: string,
  ): void => {
    const segments = [serif(`${name} lamp `), mono(intensity.toFixed(2))]
    const width = measureSegments(g, segments, S.tick)
    const center = clamp(position.x, margin + width / 2, g.w - margin - width / 2)
    drawSegments(g, segments, center - width / 2, 30, S.tick, C.ink)
  }
  lampLabel(lamps.left, activeLight.left, 'Left')
  lampLabel(lamps.right, activeLight.right, 'Right')

  c.strokeStyle = C.rule
  c.lineWidth = L.hair
  c.strokeRect(arena.x, arena.y, arena.w, arena.h)

  /* Half-wait ring: where lamp intensity falls to sqrt(1/2) of peak, at
     r = sigma*sqrt(ln 2) model units (16.65 cm), drawn as a plate ellipse.
     A dim lamp whose peak never reaches that level has no such ring. */
  const ringRx = LIGHT_SIGMA * Math.sqrt(Math.LN2) * sx
  const ringRy = LIGHT_SIGMA * Math.sqrt(Math.LN2) * sy
  const lampMark = (
    position: Readonly<{ x: number; y: number }>,
    intensity: number,
  ): void => {
    c.save()
    c.strokeStyle = C.rule
    c.lineWidth = L.hair
    if (intensity >= Math.SQRT1_2) {
      c.setLineDash([3, 4])
      c.beginPath()
      c.ellipse(position.x, position.y, ringRx, ringRy, 0, 0, TAU)
      c.stroke()
      c.setLineDash([])
    }
    c.beginPath()
    c.arc(position.x, position.y, 3.5, 0, TAU)
    c.fillStyle = C.ink
    c.fill()
    c.restore()
  }
  lampMark(lamps.left, activeLight.left)
  lampMark(lamps.right, activeLight.right)

  const ambient = frame.ambient ?? 0
  for (const bee of robots) {
    const wiggleX = ambient > 0 ? Math.sin(ambient * 2.6 + bee.x * 37 + bee.y * 17) * 1.6 : 0
    const wiggleY = ambient > 0 ? Math.cos(ambient * 2.2 + bee.x * 23 + bee.y * 31) * 1.4 : 0
    const x = arena.x + bee.x * sx + wiggleX
    const y = arena.y + bee.y * sy + wiggleY
    if (bee.wait > 0) {
      c.beginPath()
      c.arc(x, y, 4.5, 0, TAU)
      c.fillStyle = C.paper
      c.fill()
      c.strokeStyle = C.counter
      c.lineWidth = L.data
      c.setLineDash([3, 2])
      c.stroke()
      c.setLineDash([])
      c.beginPath()
      c.arc(x, y, 7, 0, TAU)
      c.strokeStyle = C.rule
      c.lineWidth = L.hair
      c.setLineDash([3, 3])
      c.stroke()
      c.setLineDash([])
    } else {
      c.beginPath()
      c.arc(x, y, 4.5, 0, TAU)
      c.fillStyle = C.system
      c.fill()
    }
  }

  const bar = arena.w * (10 / 150)
  const bx = arena.x + 10
  const by = g.h - 10
  c.strokeStyle = C.ink
  c.lineWidth = 2
  c.beginPath()
  c.moveTo(bx, by)
  c.lineTo(bx + bar, by)
  c.moveTo(bx, by - 4)
  c.lineTo(bx, by + 4)
  c.moveTo(bx + bar, by - 4)
  c.lineTo(bx + bar, by + 4)
  c.stroke()
  const scaleSegments = [mono('10 cm')]
  drawSegments(g, scaleSegments, bx, by - 14, S.tick, C.ink)

  if (!compact) {
    const segments = [soft('dashed ring = wait radius')]
    const width = measureSegments(g, segments, S.tick)
    const left = arena.x + arena.w / 2 - width / 2
    drawSegments(g, segments, left, g.h - 26, S.tick, NOTE_COLOR)
  }

  /* Counts are a readout row, not labels inside the arena: the arena is a
     collision field, and a text box wedged between robots would cover the
     very marks it counts. */
  const waitingBees = robots.filter((bee) => bee.wait > 0)
  const movingBees = robots.filter((bee) => bee.wait === 0)
  const countSegments = [
    serif('waiting '),
    mono(String(waitingBees.length)),
    serif(' · moving '),
    mono(String(movingBees.length)),
  ]
  const countWidth = measureSegments(g, countSegments, S.tick)
  drawSegments(g, countSegments, arena.x + arena.w - countWidth, g.h - 26, S.tick, C.ink)
}

const drawBeeSeries = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const C = Plot.COLOR
  const c = g.ctx
  const n = numberParam(params, 'bee-n', 20)
  const wmax = numberParam(params, 'bee-wmax', 45)
  const phase = stringParam(params, 'lamp-phase', '2')
  const ticks = Math.round(clamp(frame.t, 0, 1) * BEE_TICKS)
  const { robots, history } = simulateBees(
    BEE_W, BEE_H, n, wmax, phase, ticks,
    phase === '3' || phase === '4' ? Math.floor(BEE_TICKS / 2) : undefined,
    phase === '3' || phase === '4' ? '2' : undefined,
  )
  const maxN = Math.max(10, robots.length)

  Plot.describe(
    g.canvas,
    `${robots.length} robots relocate between lamp clusters after phase flips; each tick is one simulation update.`,
    'Cobalt and teal cluster-count traces, one per lamp.',
  )

  const p = axesPlate(
    g,
    [0, BEE_TICKS],
    [0, maxN],
    'Simulation tick',
    Plot.compact(g) ? 'Robots' : 'Waiting robots',
  )
  const claimBox = claimBand(g, p, [serif('Counts pulse as waits expire and rebuild.')])

  const series = (value: (sample: BeeSample) => number, color: string): Point[] =>
    history.map((sample, index) => point(p.x(index), p.y(value(sample))))
  const leftPoints = series((sample) => sample.left, C.system)
  const rightPoints = series((sample) => sample.right, C.reference)
  polyline(g, leftPoints, C.system, Plot.LINE.data)
  polyline(g, rightPoints, C.reference, Plot.LINE.data)

  const last = history.at(-1)
  if (!last) return

  const endX = p.x(ticks)
  const endDot = (value: number, color: string, hollow: boolean): void => {
    c.beginPath()
    c.arc(endX, p.y(value), 3, 0, TAU)
    if (hollow) {
      c.fillStyle = C.paper
      c.fill()
      c.strokeStyle = color
      c.lineWidth = 2
      c.stroke()
    } else {
      c.fillStyle = color
      c.fill()
    }
  }
  endDot(last.left, C.system, false)
  endDot(last.right, C.reference, true)

  const entries: PlaceEntry[] = []
  /* On a phone the traces are a picket fence of jumps and no 12px label can
     clear every segment; the end dots and the axis carry the series instead. */
  if (!Plot.compact(g)) {
    if (last.left === last.right) {
      if (last.left > 0) {
        entries.push({
          text: `Both ${last.left}`,
          font: Plot.SERIF,
          at: [ticks, last.left],
          color: C.ink,
          prefer: 'above',
        })
      }
    } else {
      const hi =
        last.left > last.right
          ? { name: 'Left', value: last.left }
          : { name: 'Right', value: last.right }
      const lo =
        last.left > last.right
          ? { name: 'Right', value: last.right }
          : { name: 'Left', value: last.left }
      entries.push(endEntry(g, p, `${hi.name} ${hi.value}`, Plot.SERIF, hi.value, ticks, C.ink, sideFor(p, hi.value)))
      entries.push(endEntry(g, p, `${lo.name} ${lo.value}`, Plot.SERIF, lo.value, ticks, C.ink, 'below'))
    }
  }

  const avoid: LabelBox[] = [
    claimBox,
    dotBox(endX, p.y(last.left), 4),
    dotBox(endX, p.y(last.right), 4),
    ...strokeAvoid(leftPoints),
    ...strokeAvoid(rightPoints),
  ]
  const safe = placeable(g, p, entries, avoid, p.frame)
  if (safe.length > 0) Plot.place(g, { project: p, frame: p.frame, avoid, entries: safe })
}

/* ---- Halloy cockroach / InsBot shelter model ---------------------------- */

type HalloyTrace = Readonly<{ min: number; x1: number; x2: number; r1: number }>

type HalloyRun = Readonly<{
  trace: ReadonlyArray<HalloyTrace>
  finalX1: number
  finalX2: number
  finalR1: number
}>

/* Halloy et al. (2007) held total group size at 16: C = 16 - M cockroaches
   plus M InsBots (control: 16 cockroaches, M = 0). Euler step dt = 0.25 min
   over 180 min, sampled every 4th step. This deterministic mean-field split
   is a population fraction, not the stochastic trial win rate. */
const simulateHalloy = (M: number, beta: number, S: number): HalloyRun => {
  const Cn = Math.max(0, 16 - M)
  const mu = 0.06
  const muR = 0.18
  const thDark = 0.22
  const thLight = 0.42
  const thRDark = 0.55
  const thRLight = 0.015
  const rho = 180
  const nExp = 2.2
  const omega = 0.4
  const gamma = 0.3
  const delta = 0.8
  let x1 = 0
  let x2 = 0
  let r1 = 0
  let r2 = 0
  const dt = 0.25
  const steps = 720
  const trace: HalloyTrace[] = []
  for (let t = 0; t <= steps; t++) {
    if (t % 4 === 0) trace.push({ min: t * dt, x1, x2, r1 })
    const xe = Math.max(0, Cn - x1 - x2)
    const re = Math.max(0, M - r1 - r2)
    const R1 = mu * Math.max(0, 1 - (x1 + omega * r1) / S)
    const R2 = mu * Math.max(0, 1 - (x2 + omega * r2) / S)
    const Rr1 = muR * Math.max(0, 1 - (x1 + omega * r1) / S)
    const Rr2 = muR * Math.max(0, 1 - (x2 + omega * r2) / S)
    const Q1 = thLight / (1 + rho * Math.pow(Math.max(0, x1 + beta * r1) / S, nExp))
    const Q2 = thDark / (1 + rho * Math.pow(Math.max(0, x2 + beta * r2) / S, nExp))
    const Qr1 = thRLight / (1 + rho * Math.pow(Math.max(0, gamma * x1 + delta * r1) / S, nExp))
    const Qr2 = thRDark / (1 + rho * Math.pow(Math.max(0, gamma * x2 + delta * r2) / S, nExp))
    x1 = clamp(x1 + dt * (R1 * xe - Q1 * x1), 0, Cn)
    x2 = clamp(x2 + dt * (R2 * xe - Q2 * x2), 0, Cn)
    r1 = clamp(r1 + dt * (Rr1 * re - Qr1 * r1), 0, M)
    r2 = clamp(r2 + dt * (Rr2 * re - Qr2 * r2), 0, M)
  }
  return { trace, finalX1: x1, finalX2: x2, finalR1: r1 }
}

/* The decisive crossover is the last sign change after the initial
   transient: both shelters start empty, so the t=0 meeting is not a crossing. */
type Cross = Readonly<{ min: number; value: number }>

const findCross = (trace: ReadonlyArray<HalloyTrace>): Cross | undefined => {
  let cross: Cross | undefined = undefined
  let previous: HalloyTrace | undefined = undefined
  for (const sample of trace) {
    if (previous !== undefined && previous.min > 1) {
      const da = previous.x1 - previous.x2
      const db = sample.x1 - sample.x2
      if (da * db <= 0 && (Math.abs(da) > 1e-3 || Math.abs(db) > 1e-3)) {
        const f = Math.abs(da) / (Math.abs(da) + Math.abs(db) || 1)
        cross = {
          min: previous.min + f * (sample.min - previous.min),
          value: (previous.x1 + previous.x2 + sample.x1 + sample.x2) / 4,
        }
      }
    }
    previous = sample
  }
  return cross
}

/* Story positions for the ODE: the first frame lands in the transient, the
   middle frame on the crossover, the last on the settled state. */
const odeMoment = (t: number, crossT: number): number => {
  const u = clamp(t, 0, 1)
  if (u <= 0.34) return (u / 0.34) * crossT * 0.75
  if (u <= 0.67) return crossT
  return crossT + ((u - 0.67) / 0.33) * (180 - crossT)
}

const drawCybOde = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const C = Plot.COLOR
  const c = g.ctx
  const M = numberParam(params, 'cyb-m', 4)
  const beta = numberParam(params, 'cyb-beta', 1.2)
  const shelter = numberParam(params, 'cyb-s', 20)
  const result = simulateHalloy(M, beta, shelter)
  const final = result.trace.at(-1) ?? { min: 0, x1: 0, x2: 0, r1: 0 }
  const lightWins = result.finalX1 > result.finalX2
  const winner = lightWins ? 'Light shelter' : 'Dark shelter'
  const cross = findCross(result.trace)
  const crossT = cross ? cross.min : 90
  const moment = odeMoment(frame.t, crossT)
  const shown = result.trace.filter((sample) => sample.min <= moment + 1e-9)
  const last = shown.at(-1) ?? { min: 0, x1: 0, x2: 0, r1: 0 }
  const compact = Plot.compact(g)

  Plot.describe(
    g.canvas,
    `At β=${beta.toFixed(2)}, cockroach occupancy settles with the ${winner.toLowerCase()} winning.`,
    'Light and dark shelter occupancy and robot count over 180 minutes.',
  )

  const p = axesPlate(
    g,
    [0, 180],
    [0, 16],
    'Time [min]',
    compact ? 'Occupancy' : 'Occupancy [cockroaches · robots]',
  )

  const lead = last.x1 >= last.x2 ? 'light' : 'dark'
  const claimSegments: TypeSegment[] =
    frame.t < 0.34
      ? [serif(`Shelters and robots fill from empty; the ${lead} shelter leads.`)]
      : frame.t < 0.67
        ? cross
          ? [serif('Crossover at '), mono(`${cross.min.toFixed(0)} min.`)]
          : [serif(`${lead === 'light' ? 'Light' : 'Dark'} leads throughout.`)]
        : [
            serif('Steady: light '),
            mono(last.x1.toFixed(1)),
            serif(', dark '),
            mono(last.x2.toFixed(1)),
            serif('.'),
          ]
  const claimBox = claimBand(g, p, claimSegments)

  const lightPoints = shown.map((v) => point(p.x(v.min), p.y(v.x1)))
  const darkPoints = shown.map((v) => point(p.x(v.min), p.y(v.x2)))
  const robotPoints = shown.map((v) => point(p.x(v.min), p.y(v.r1)))
  polyline(g, lightPoints, C.reference, Plot.LINE.data)
  polyline(g, darkPoints, C.system, Plot.LINE.data)
  polyline(g, robotPoints, C.counter, Plot.LINE.data, [5, 4])

  const settled = frame.t >= 0.67
  const avoid: LabelBox[] = [
    claimBox,
    ...strokeAvoid(lightPoints),
    ...strokeAvoid(darkPoints),
    ...strokeAvoid(robotPoints),
  ]

  if (settled) {
    const steady = lightWins ? final.x1 : final.x2
    const sy = p.y(steady)
    polyline(g, [point(p.frame.left, sy), point(p.frame.right, sy)], C.rule, Plot.LINE.hair, [6, 4])
    avoid.push({ left: p.frame.left, top: sy - 1, width: p.frame.right - p.frame.left, height: 2 })
  }

  const endX = p.x(moment)
  const endDot = (value: number, color: string, hollow: boolean): void => {
    c.beginPath()
    c.arc(endX, p.y(value), 3, 0, TAU)
    if (hollow) {
      c.fillStyle = C.paper
      c.fill()
      c.strokeStyle = color
      c.lineWidth = 2
      c.stroke()
    } else {
      c.fillStyle = color
      c.fill()
    }
  }
  endDot(last.x1, C.reference, true)
  endDot(last.x2, C.system, false)
  endDot(last.r1, C.counter, false)

  if (cross && moment >= cross.min - 1e-9) {
    c.beginPath()
    c.arc(p.x(cross.min), p.y(cross.value), 3.5, 0, TAU)
    c.fillStyle = C.ink
    c.fill()
    avoid.push(dotBox(p.x(cross.min), p.y(cross.value), 6))
  }

  const entries: PlaceEntry[] = []
  if (settled) {
    /* Spread the three end labels along the traces, each anchored on the
       value the trace actually has at that x, so a label never floats over a
       different part of its own curve. */
    const valueAt = (min: number, pick: (sample: HalloyTrace) => number): number => {
      const sample = result.trace[Math.round(min)] ?? final
      return pick(sample)
    }
    const darkAt = valueAt(140, (s) => s.x2)
    const robotsAt = valueAt(100, (s) => s.r1)
    entries.push({
      text: `steady ${(lightWins ? final.x1 : final.x2).toFixed(1)}`,
      font: Plot.MONO,
      at: [70, lightWins ? final.x1 : final.x2],
      color: C.ink,
      prefer: 'above',
    })
    entries.push(endEntry(g, p, `Light ${last.x1.toFixed(1)}`, Plot.SERIF, last.x1, 180, C.ink, 'above'))
    entries.push(endEntry(g, p, `Dark ${darkAt.toFixed(1)}`, Plot.SERIF, darkAt, 140, C.ink, 'above'))
    if (!compact) {
      entries.push(endEntry(g, p, `Robots ${robotsAt.toFixed(1)}`, Plot.SERIF, robotsAt, 100, C.ink, 'below'))
    }
  }
  avoid.push(
    dotBox(endX, p.y(last.x1), 4),
    dotBox(endX, p.y(last.x2), 4),
    dotBox(endX, p.y(last.r1), 4),
  )
  const safe = placeable(g, p, entries, avoid, p.frame)
  if (safe.length > 0) Plot.place(g, { project: p, frame: p.frame, avoid, entries: safe })
}

type SharePoint = Readonly<{ beta: number; share: number }>

const findTip = (points: ReadonlyArray<SharePoint>): number => {
  let previous: SharePoint | undefined = undefined
  let closest: SharePoint | undefined = undefined
  for (const sample of points) {
    if (previous !== undefined && (previous.share - 0.5) * (sample.share - 0.5) <= 0) {
      const f = (0.5 - previous.share) / (sample.share - previous.share || 1)
      return previous.beta + f * (sample.beta - previous.beta)
    }
    if (closest === undefined || Math.abs(sample.share - 0.5) < Math.abs(closest.share - 0.5)) {
      closest = sample
    }
    previous = sample
  }
  return closest?.beta ?? 0
}

const interpolateShare = (points: ReadonlyArray<SharePoint>, x: number): number => {
  const index = Math.max(0, Math.min(points.length - 2, Math.floor(x * 10)))
  const a = points.at(index)
  const b = points.at(index + 1)
  if (!a || !b) return 0.5
  const span = b.beta - a.beta
  const f = span === 0 ? 0 : (x - a.beta) / span
  return a.share + f * (b.share - a.share)
}

const drawCybSweep = (g: FigureCanvas, params: FigureParams, frame: FrameState): void => {
  const C = Plot.COLOR
  const c = g.ctx
  const M = numberParam(params, 'cyb-m', 4)
  const beta = numberParam(params, 'cyb-beta', 1.2)
  const shelter = numberParam(params, 'cyb-s', 20)
  const compact = Plot.compact(g)
  const betas = Array.from({ length: 21 }, (_, index) => index / 10)
  const lineFor = (count: number): ReadonlyArray<SharePoint> =>
    betas.map((value) => {
      const run = simulateHalloy(count, value, shelter)
      const total = run.finalX1 + run.finalX2
      return { beta: value, share: total > 0.1 ? run.finalX1 / total : 0.5 }
    })
  const active = lineFor(M)
  const base = lineFor(0)
  const tip = findTip(active)
  const tipY = interpolateShare(active, tip)
  const firstShare = active[0]?.share ?? 0.5
  const lastShare = active.at(-1)?.share ?? 0.5
  /* With no InsBots the sweep is flat: there is no tipping point to mark. */
  const flat = Math.abs(lastShare - firstShare) < 0.06

  /* The story walks the sweep: below the tipping point, at it, above it. The
     slider's own needle stays live at the chosen β. */
  const t = clamp(frame.t, 0, 1)
  const probe = clamp(t <= 0.5 ? tip - (0.5 - t) * 1.3 : tip + (t - 0.5) * 1.3, 0.04, 1.96)
  const probeShare = interpolateShare(active, probe)
  const atTip = t > 0.4 && t < 0.6

  Plot.describe(
    g.canvas,
    `The final light shelter fraction crosses 50% at β≈${tip.toFixed(2)} for M=${M} robots; current β=${beta.toFixed(2)}.`,
    'Final light shelter fraction against pheromone acceptance for the selected robot count and no robots.',
  )

  const p = axesPlate(g, [0, 2], [0, 1], 'Pheromone acceptance β', 'Final light share')
  /* The claim row carries the story moment's number: below, at, above the
     tipping point. It sits above the frame, so it never needs a slot that the
     curves occupy. */
  const claimSegments: TypeSegment[] = flat
    ? [serif('No robots: β leaves the colony in the dark.')]
    : atTip
      ? [serif('At '), mono(`β*=${tip.toFixed(2)}`), serif(': 50/50.')]
      : [
          serif(probe < tip ? 'Below ' : 'Above '),
          mono(`β*=${tip.toFixed(2)}`),
          serif(': light '),
          mono(probeShare.toFixed(2)),
          serif('.'),
        ]
  const claimBox = claimBand(g, p, claimSegments)

  const half = p.y(0.5)
  polyline(g, [point(p.frame.left, half), point(p.frame.right, half)], C.rule, Plot.LINE.hair)

  const activePoints = active.map((sample) => point(p.x(sample.beta), p.y(sample.share)))
  const basePoints = base.map((sample) => point(p.x(sample.beta), p.y(sample.share)))
  polyline(g, activePoints, C.system, Plot.LINE.data)
  polyline(g, basePoints, C.reference, Plot.LINE.data, [5, 4])

  const needle = p.x(beta)
  polyline(g, [point(needle, p.frame.top), point(needle, p.frame.bottom)], C.rule, Plot.LINE.hair, [3, 3])

  if (!flat) {
    c.beginPath()
    c.arc(p.x(tip), p.y(tipY), 4.5, 0, TAU)
    c.fillStyle = C.system
    c.fill()
    c.strokeStyle = C.paper
    c.lineWidth = 2
    c.stroke()
  }

  const activeLast = active.at(-1) ?? { beta: 0, share: 0.5 }
  const baseLast = base.at(-1) ?? { beta: 0, share: 0.5 }
  const entries: PlaceEntry[] = [
    endEntry(g, p, `M=${M}`, Plot.MONO, activeLast.share, 2, C.ink, sideFor(p, activeLast.share)),
  ]
  if (!compact && M !== 0) {
    entries.push(endEntry(g, p, 'M=0', Plot.MONO, baseLast.share, 2, C.ink, sideFor(p, baseLast.share)))
  }
  if (!atTip && !flat) {
    c.beginPath()
    c.arc(p.x(probe), p.y(probeShare), 3, 0, TAU)
    c.fillStyle = C.ink
    c.fill()
  }
  const avoid: LabelBox[] = [
    claimBox,
    { left: needle - 1, top: p.frame.top, width: 2, height: p.frame.bottom - p.frame.top },
    ...strokeAvoid(activePoints),
    ...strokeAvoid(basePoints),
  ]
  const safe = placeable(g, p, entries, avoid, p.frame)
  if (safe.length > 0) Plot.place(g, { project: p, frame: p.frame, avoid, entries: safe })
}

/* The source's lamp-phase and cyborg-preset radios: the lamp phases are ported
   as a Radio group on both bee figures. The cyborg preset only wrote the three
   sliders, and FigureSpec controls cannot write each other, so the sliders
   carry that state directly and every preset condition stays reachable. */

const beeControls: ReadonlyArray<FigureControl> = [
  { kind: 'Slider', id: 'bee-n', label: 'Swarm size N', min: 2, max: 40, step: 2, value: 20, unit: ' robots' },
  { kind: 'Slider', id: 'bee-wmax', label: 'Max wait wmax', min: 10, max: 90, step: 5, value: 45, unit: ' ticks' },
  {
    kind: 'Radio',
    name: 'lamp-phase',
    label: 'Lamp phase',
    options: [
      { value: '1', label: 'P1: Off / Dim' },
      { value: '2', label: 'P2: Bright / Dim' },
      { value: '3', label: 'P3: Dim / Bright' },
      { value: '4', label: 'P4: Dim / Off' },
    ],
  },
]

const cybControls: ReadonlyArray<FigureControl> = [
  { kind: 'Slider', id: 'cyb-m', label: 'InsBot count M', min: 0, max: 8, step: 1, value: 4, unit: ' robots' },
  { kind: 'Slider', id: 'cyb-beta', label: 'Odor coupling β', min: 0, max: 2, step: 0.1, value: 1.2, unit: '' },
  { kind: 'Slider', id: 'cyb-s', label: 'Shelter capacity S', min: 10, max: 28, step: 2, value: 20, unit: '' },
]

const figureHeight = (cssWidth: number): number => (cssWidth < 560 ? 360 : 300)

export const figures04: ReadonlyArray<FigureSpec> = [
  {
    id: 'canvas-bee',
    title: 'BEECLUST robots aggregate under the brightest lamp',
    summary: 'BEECLUST robots gather under the brighter lamp.',
    controls: beeControls,
    height: figureHeight,
    frames: [
      {
        caption: 'Robots start scattered, each on its own heading.',
        t: 0,
      },
      {
        caption: 'Collisions stop robots under the lamps and their waits begin.',
        t: 0.2,
      },
      {
        caption: 'Collisions rebuild the waiting ring under the lamp.',
        t: 0.5,
      },
      {
        caption: 'The ring keeps dissolving and re-forming as waits expire.',
        t: 1,
      },
    ],
    draw: drawBeeArena,
  },
  {
    id: 'canvas-bee-ts',
    title: 'Cluster counts track the lamp phases',
    summary: 'Cluster counts change as lamp phases shift.',
    controls: beeControls,
    height: figureHeight,
    frames: [
      {
        caption: 'Both counts drop to zero as the first waits expire together.',
        t: 0.2,
      },
      {
        caption: 'Collisions rebuild the cluster on the brighter side.',
        t: 0.5,
      },
      {
        caption: 'Waiters stay only under the bright lamp; the dim lamp keeps none.',
        t: 1,
      },
    ],
    draw: drawBeeSeries,
  },
  {
    id: 'canvas-cyb-ode',
    title: 'Social retention settles each shelter at its steady occupancy',
    summary: 'Cockroach occupancy approaches shelter steady states over time.',
    controls: cybControls,
    height: figureHeight,
    frames: [
      {
        caption: 'Both shelters start empty and fill together; the dark shelter leads first.',
        t: 0.15,
      },
      {
        caption: 'The light shelter overtakes the dark one at the crossover.',
        t: 0.5,
      },
      {
        caption: 'Entrance balances exit and the shelters settle at their steady shares.',
        t: 1,
      },
    ],
    draw: drawCybOde,
  },
  {
    id: 'canvas-cyb-sweep',
    title: 'Pheromone acceptance tips the colony into the light shelter',
    summary: 'Final light shelter fraction varies with robot pheromone acceptance.',
    controls: cybControls,
    height: figureHeight,
    frames: [
      {
        caption: 'Weak odour coupling leaves the colony in the dark shelter.',
        t: 0,
      },
      {
        caption: 'At the tipping point, light and dark split the colony evenly.',
        t: 0.5,
      },
      {
        caption: 'Strong odour coupling locks the colony into the light shelter.',
        t: 1,
      },
    ],
    draw: drawCybSweep,
  },
]

/* The arena core is pure and exported so numeric checks can drive it. */
export { simulateBees }

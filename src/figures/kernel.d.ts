/* Hand-written types for kernel.js, the figure kernel ported from the static
   reports. It draws in CSS pixels with a DPR-aware backing store, so a 12px
   label is 12px on every screen. Only the surface the figures use is typed. */

export type Box = Readonly<{ x: number; y: number; w: number; h: number }>

export type Frame = Readonly<{ left: number; right: number; top: number; bottom: number }>

export type FigureContext = Readonly<{
  ctx: CanvasRenderingContext2D
  w: number
  h: number
  dpr: number
  canvas: HTMLCanvasElement
}>

export type Projection = Readonly<{
  x: (value: number) => number
  y: (value: number) => number
  invX: (pixel: number) => number
  invY: (pixel: number) => number
  k: number
  box: Box
  frame: Frame
}>

export type FigureHandle = Readonly<{
  redraw: () => void
  readonly width: number
  readonly height: number
}>

export type FigureOptions = Readonly<{
  height?: number | ((cssWidth: number) => number)
  draw: (g: FigureContext) => void
}>

export type TextOptions = Readonly<{
  size?: number
  weight?: number
  color?: string
  align?: CanvasTextAlign
  baseline?: CanvasTextBaseline
  font?: string
}>

export type TagOptions = Readonly<{
  text: string
  at: readonly [number, number]
  side?: 'right' | 'left' | 'above' | 'below' | 'center'
  color?: string
  size?: number
  pip?: number
  project: Projection
}>

export type FitOptions = Readonly<{
  box?: Box
  x: readonly [number, number]
  y: readonly [number, number]
  yUp?: boolean
  /* Independent x and y scales for plots whose axes carry different units. */
  fill?: boolean
}>

export type AxesOptions = FitOptions &
  Readonly<{
    xTicks?: number
    yTicks?: number
    xLabel?: string
    yLabel?: string
    grid?: boolean
  }>

export type ContourOptions = Readonly<{
  nx: number
  ny: number
  x: (index: number) => number
  y: (index: number) => number
  value: (i: number, j: number) => number
  levels: ReadonlyArray<number>
  project: Projection
  color?: string
  width?: number
}>

export type Contour = Readonly<{
  level: number
  segments: ReadonlyArray<readonly [readonly [number, number], readonly [number, number]]>
}>

export type TweenOptions = Readonly<{
  duration?: number
  render: (eased: number) => void
  done?: () => void
}>

export type TweenHandle = Readonly<{ cancel: () => void }>

export type PlaceEntry = Readonly<{
  text: string
  at: readonly [number, number]
  color?: string
  size?: number
  font?: string
  prefer?: 'right' | 'left' | 'above' | 'below'
}>

export type PlaceOptions = Readonly<{
  entries: ReadonlyArray<PlaceEntry>
  project: Projection
  frame?: Frame
  avoid?: ReadonlyArray<Readonly<{ left: number; top: number; width: number; height: number }>>
}>

type ColorRole =
  | 'system'
  | 'counter'
  | 'reference'
  | 'ink'
  | 'muted'
  | 'tick'
  | 'rule'
  | 'grid'
  | 'paper'

export const Plot: Readonly<{
  COLOR: Readonly<Record<ColorRole, string>>
  SIZE: Readonly<{ tick: number; label: number; claim: number; title: number; min: number }>
  LINE: Readonly<{ hair: number; guide: number; data: number }>
  FONT: string
  labelAlpha: number
  setLabelAlpha: (value: number) => void
  SERIF: string
  MONO: string
  reducedMotion: () => boolean
  easeOut: (t: number) => number
  tween: (options: TweenOptions) => TweenHandle
  figure: (canvas: HTMLCanvasElement, options: FigureOptions) => FigureHandle
  text: (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, options?: TextOptions) => number
  tag: (g: FigureContext, options: TagOptions) => Readonly<{ left: number; top: number; width: number; height: number }>
  compact: (g: FigureContext) => boolean
  place: (
    g: FigureContext,
    options: PlaceOptions,
  ) => ReadonlyArray<Readonly<{ left: number; top: number; width: number; height: number }>>
  tint: (base: string, t: number, alpha?: number) => string
  fit: (g: FigureContext, options: FitOptions) => Projection
  axes: (g: FigureContext, options: AxesOptions) => Projection
  ticks: (min: number, max: number, count?: number) => ReadonlyArray<number>
  contours: (ctx: CanvasRenderingContext2D, options: ContourOptions) => ReadonlyArray<Contour>
  describe: (canvas: HTMLCanvasElement, label: string, fallback?: string) => void
}>

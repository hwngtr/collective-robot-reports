/* The contract every interactive figure implements.

   A figure is a canvas plus a small set of controls. The controls are data,
   not markup: the host element renders them, reads their values into
   `FigureParams`, and redraws on every change. The draw function receives the
   live canvas size in CSS pixels, so it never assumes a design width. */

export type FigureCanvas = Readonly<{
  ctx: CanvasRenderingContext2D
  w: number
  h: number
  dpr: number
  canvas: HTMLCanvasElement
}>

export type FigureSlider = Readonly<{
  kind: 'Slider'
  id: string
  label: string
  min: number
  max: number
  step: number
  value: number
  unit: string
}>

export type FigureRadio = Readonly<{
  kind: 'Radio'
  name: string
  label: string
  options: ReadonlyArray<Readonly<{ value: string; label: string }>>
}>

export type FigureControl = FigureSlider | FigureRadio

/* Values are keyed by slider id and by radio name. */
export type FigureParams = Readonly<Record<string, number | string>>

/* One step of a figure's story. `t` is the position on that story in [0, 1]:
   a moment in a simulation, a level of noise, a parameter value. The caption
   is one sentence, written for the DOM, never drawn on the canvas. */
export type FigureFrame = Readonly<{ caption: string; t: number }>

/* Handed to draw for the frame the reader is on. Figures without frames
   receive index 0 and t 0. */
export type FrameState = Readonly<{ index: number; t: number }>

export type FigureDraw = (
  canvas: FigureCanvas,
  params: FigureParams,
  frame: FrameState,
) => void

export type FigureSpec = Readonly<{
  id: string
  title: string
  summary: string
  controls: ReadonlyArray<FigureControl>
  /* An alternative rendering of the same simulation: different objects,
     different visual language, identical parameters and storyboard. The
     host toggles between `draw` (the editorial original) and this one. */
  alt?: Readonly<{ title: string; draw: FigureDraw }>
  /* A storyboard figure: the reader steps through these instead of watching
     continuous motion. Each frame redraws as a still, so nothing moves under
     the labels. */
  frames?: ReadonlyArray<FigureFrame>
  height?: (cssWidth: number) => number
  draw: FigureDraw
}>

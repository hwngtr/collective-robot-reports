import { Schema } from 'effect'
import { CustomElement } from 'foldkit'

import { Plot, type FigureHandle } from './kernel'
import { figures } from './registry'
import type { FigureControl, FigureParams } from './types'

export const FigureView = CustomElement.define({
  tag: 'figure-view',
  properties: {
    figureId: Schema.String,
    label: Schema.String,
    /* A compact figure is a bare canvas: no controls, no story chrome. It is
       used inside prose, next to the formula it plots. */
    compact: Schema.Boolean,
  },
  events: {},
})

const controlElement = (control: FigureControl): HTMLElement => {
  if (control.kind === 'Slider') {
    const wrap = document.createElement('label')
    wrap.className = 'figure-control'
    const name = document.createElement('span')
    name.className = 'figure-control-label'
    name.textContent = control.label
    const input = document.createElement('input')
    input.type = 'range'
    input.id = control.id
    input.name = control.id
    input.min = String(control.min)
    input.max = String(control.max)
    input.step = String(control.step)
    input.value = String(control.value)
    const output = document.createElement('output')
    output.htmlFor = control.id
    const show = () => {
      output.textContent = `${snapToStep(Number(input.value), control.step)}${control.unit}`
    }
    input.addEventListener('input', show)
    show()
    wrap.append(name, input, output)
    return wrap
  }

  const fieldset = document.createElement('fieldset')
  fieldset.className = 'figure-control figure-control-radio'
  const legend = document.createElement('legend')
  legend.textContent = control.label
  fieldset.appendChild(legend)
  control.options.forEach((option, index) => {
    const label = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'radio'
    input.name = control.name
    input.value = option.value
    input.checked = index === 0
    label.append(input, document.createTextNode(option.label))
    fieldset.appendChild(label)
  })
  return fieldset
}

const paramsFromControls = (root: HTMLElement): FigureParams => {
  const params: Record<string, number | string> = {}
  root.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach((input) => {
    params[input.name] = snapToStep(Number(input.value), Number(input.step) || 1)
  })
  root.querySelectorAll<HTMLInputElement>('input[type="radio"]:checked').forEach((input) => {
    params[input.name] = input.value
  })
  return params
}

/* A range input's value is a double, so dragging can surface values like
   0.24000000000000002. Snap to the control's own step and print only the
   digits that step justifies: the figure and its readout then agree, and a
   value can no longer wobble between two neighbours. */
const stepDigits = (step: number): number =>
  step >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(step) - 1e-9))

const snapToStep = (value: number, step: number): number =>
  Number((Math.round(value / step) * step).toFixed(stepDigits(step)))

const pad = (value: number): string => String(value).padStart(2, '0')

export class FigureViewElement extends HTMLElement {
  #figureId = ''
  #label = ''
  #compact = false
  #mountedId = ''
  #figure: FigureHandle | null = null
  #frame = 0
  #displayT = 0
  #motion = 0
  #reveal = 1
  #onThemeChange = () => {
    this.#figure?.redraw()
    this.#updateAmbientLoop()
  }
  #ambient = 0
  #ambientRaf = 0
  #ambientLastTick = 0
  #ambientLastPaint = 0
  #ambientVisible = false
  #ambientObserver: IntersectionObserver | null = null
  #motionQuery: MediaQueryList | null = null
  #dipTimer = 0

  get figureId(): string {
    return this.#figureId
  }

  set figureId(value: string) {
    if (value === this.#figureId) {
      return
    }
    this.#figureId = value
    if (this.isConnected) {
      this.#mount()
    }
  }

  get label(): string {
    return this.#label
  }

  set label(value: string) {
    this.#label = value
    const canvas = this.querySelector('canvas')
    if (canvas) {
      canvas.setAttribute('aria-label', value)
    }
  }

  get compact(): boolean {
    return this.#compact
  }

  set compact(value: boolean) {
    if (value === this.#compact) {
      return
    }
    this.#compact = value
    /* Compact changes the markup, not just a style, so remount even when the
       figure id is unchanged. */
    if (this.isConnected) {
      this.#mountedId = ''
      this.#mount()
    }
  }

  connectedCallback() {
    window.addEventListener('collective-robot:theme', this.#onThemeChange)
    this.#motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    this.#motionQuery.addEventListener('change', this.#onThemeChange)
    this.#mount()
  }

  disconnectedCallback() {
    window.removeEventListener('collective-robot:theme', this.#onThemeChange)
    this.#motionQuery?.removeEventListener('change', this.#onThemeChange)
    this.#motionQuery = null
    this.#ambientObserver?.disconnect()
    this.#ambientObserver = null
    this.#stopAmbientLoop()
    this.#ambientVisible = false
    window.clearTimeout(this.#dipTimer)
    this.#cancelMotion()
    this.replaceChildren()
    this.#mountedId = ''
    this.#figure = null
  }

  #mount() {
    if (this.#mountedId === this.#figureId) {
      return
    }
    const spec = figures[this.#figureId]
    if (!spec) {
      return
    }
    this.#mountedId = this.#figureId
    this.#frame = 0
    this.#cancelMotion()

    const controls = document.createElement('div')
    controls.className = 'figure-controls'
    if (!this.#compact) {
      spec.controls.forEach((control) => controls.appendChild(controlElement(control)))
    }

    const canvas = document.createElement('canvas')
    canvas.className = 'figure-canvas'
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', this.#label || spec.summary)
    canvas.setAttribute('width', '880')
    canvas.setAttribute('height', '300')

    const frames = this.#compact ? undefined : spec.frames
    this.#displayT = frames && frames.length > 0 ? (frames[0]?.t ?? 0) : 0
    const story = frames && frames.length > 1 ? document.createElement('div') : null
    let count: HTMLElement | null = null
    let caption: HTMLElement | null = null
    let previous: HTMLButtonElement | null = null
    let next: HTMLButtonElement | null = null

    if (story) {
      story.className = 'figure-story'
      const nav = document.createElement('div')
      nav.className = 'figure-story-nav'
      previous = document.createElement('button')
      previous.type = 'button'
      previous.className = 'figure-story-step'
      previous.setAttribute('aria-label', 'Previous frame')
      previous.textContent = '←'
      count = document.createElement('span')
      count.className = 'figure-story-count'
      count.setAttribute('aria-hidden', 'true')
      next = document.createElement('button')
      next.type = 'button'
      next.className = 'figure-story-step'
      next.setAttribute('aria-label', 'Next frame')
      next.textContent = '→'
      nav.append(previous, count, next)
      caption = document.createElement('p')
      caption.className = 'figure-story-caption'
      caption.setAttribute('aria-live', 'polite')
      story.append(nav, caption)

      const step = (delta: number, instant = false) => {
        if (!frames) return
        const list = frames
        const index = Math.max(0, Math.min(list.length - 1, this.#frame + delta))
        if (index === this.#frame) return
        this.#frame = index
        this.#reveal = 1
        this.#syncStory(list, count, caption, previous, next)
        const target = list[index]
        if (!target) return
        if (instant) {
          this.#cancelMotion()
          this.#displayT = target.t
          this.#figure?.redraw()
        } else {
          this.#dipCanvas()
          this.#animateTo(target.t)
        }
      }
      previous.addEventListener('click', () => step(-1))
      next.addEventListener('click', () => step(1))
      story.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowLeft') {
          event.preventDefault()
          step(-1, true)
        } else if (event.key === 'ArrowRight') {
          event.preventDefault()
          step(1, true)
        }
      })
      this.#syncStory(frames ?? [], count, caption, previous, next)
    }

    const frameState = () => {
      const frames = this.#compact ? undefined : spec.frames
      return {
        index: this.#frame,
        t: this.#displayT,
        ambient: document.documentElement.dataset.theme === 'dark' ? this.#ambient : 0,
      }
    }

    this.#figure = Plot.figure(canvas, {
      height: (cssWidth) =>
        spec.height ? spec.height(cssWidth) : Math.max(240, Math.min(420, cssWidth * 0.55)),
      draw: (g) =>
        spec.draw(
          { ctx: g.ctx, w: g.w, h: g.h, dpr: g.dpr, canvas: g.canvas },
          { ...paramsFromControls(controls), reveal: this.#reveal },
          frameState(),
        ),
    })

    this.#ambientObserver?.disconnect()
    if (typeof IntersectionObserver !== 'undefined') {
      this.#ambientObserver = new IntersectionObserver(
        (entries) => {
          this.#ambientVisible = entries.some((entry) => entry.isIntersecting)
          this.#updateAmbientLoop()
        },
        { threshold: 0.05 },
      )
      this.#ambientObserver.observe(canvas)
    } else {
      this.#ambientVisible = true
    }
    this.#updateAmbientLoop()

    if (typeof document !== 'undefined' && document.fonts) {
      void document.fonts.ready.then(() => {
        if (this.isConnected) this.#figure?.redraw()
      })
    }

    /* Figures paint their end state on mount. The draw-on reveal was removed
       by /remove-animations: re-animating functional data on every visit
       failed the gate. `reveal` stays at 1 for specs that read it. */
    this.#reveal = 1

    const onControl = () => {
      this.#cancelMotion()
      const target = frames?.[this.#frame]
      if (target) this.#displayT = target.t
      this.#figure?.redraw()
    }
    controls.addEventListener('input', onControl)
    controls.addEventListener('change', onControl)

    const parts: Array<HTMLElement> = []
    if (!this.#compact && spec.controls.length > 0) parts.push(controls)
    parts.push(canvas)
    if (story) parts.push(story)
    this.replaceChildren(...parts)
  }

  /* Step between frames by tweening the story parameter, not by cutting.
     The host owns the clock so no figure has to: t is interpolated with
     ease-in-out, so marks travel and labels stay legible the whole way. A
     second step mid-flight retargets from the current t, which is the
     interruptible behaviour the glossary asks for. */
  #animateTo(target: number): void {
    this.#cancelMotion()
    const from = this.#displayT
    if (from === target || Plot.reducedMotion()) {
      this.#displayT = target
      this.#figure?.redraw()
      return
    }
    const duration = 350
    const start = performance.now()
    let lastDrawnT = Number.NaN
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      const eased =
        progress < 0.5
          ? 4 * progress * progress * progress
          : 1 - Math.pow(-2 * progress + 2, 3) / 2
      this.#displayT = from + (target - from) * eased
      if (progress === 1 || Number.isNaN(lastDrawnT) || Math.abs(this.#displayT - lastDrawnT) > 0.02) {
        lastDrawnT = this.#displayT
        this.#figure?.redraw()
      }
      if (progress < 1) {
        this.#motion = requestAnimationFrame(tick)
      } else {
        this.#displayT = target
        this.#motion = 0
        this.#figure?.redraw()
      }
    }
    this.#motion = requestAnimationFrame(tick)
  }

  /* Dark-mode ambient life: a visible figure in the dark theme breathes at
     30fps so mechanism motion (flowing dashes, shimmering samples) can run.
     Light mode, reduced motion, off-screen, and hidden tabs never tick. */
  #ambientWanted(): boolean {
    return (
      document.documentElement.dataset.theme === 'dark' &&
      !Plot.reducedMotion() &&
      this.#ambientVisible &&
      !document.hidden &&
      this.#figure !== null
    )
  }

  #updateAmbientLoop(): void {
    if (this.#ambientWanted()) {
      if (this.#ambientRaf === 0) {
        this.#ambientLastTick = 0
        this.#ambientLastPaint = 0
        this.#ambientRaf = requestAnimationFrame(this.#tickAmbient)
      }
    } else {
      this.#stopAmbientLoop()
    }
  }

  #stopAmbientLoop(): void {
    if (this.#ambientRaf !== 0) {
      cancelAnimationFrame(this.#ambientRaf)
      this.#ambientRaf = 0
    }
    this.#ambientLastTick = 0
    this.#ambientLastPaint = 0
  }

  #tickAmbient = (now: number): void => {
    this.#ambientRaf = 0
    if (!this.#ambientWanted() || !this.isConnected) {
      return
    }
    if (this.#ambientLastTick !== 0) {
      this.#ambient += Math.min(100, now - this.#ambientLastTick) / 1000
    }
    this.#ambientLastTick = now
    if (now - this.#ambientLastPaint >= 33) {
      this.#ambientLastPaint = now
      this.#figure?.redraw()
    }
    this.#ambientRaf = requestAnimationFrame(this.#tickAmbient)
  }

  /* Pointer steps pulse the plate while the tween runs; keyboard steps
     land instant with no pulse. Dark theme only. */
  #dipCanvas(): void {
    if (document.documentElement.dataset.theme !== 'dark' || Plot.reducedMotion()) return
    const canvas = this.querySelector('canvas')
    if (!canvas) return
    canvas.classList.add('fig-dip')
    window.clearTimeout(this.#dipTimer)
    this.#dipTimer = window.setTimeout(() => canvas.classList.remove('fig-dip'), 90)
  }

  #cancelMotion(): void {
    if (this.#motion !== 0) {
      cancelAnimationFrame(this.#motion)
      this.#motion = 0
    }
  }

  #syncStory(
    frames: ReadonlyArray<{ caption: string }>,
    count: HTMLElement | null,
    caption: HTMLElement | null,
    previous: HTMLButtonElement | null,
    next: HTMLButtonElement | null,
  ) {
    const frame = frames[this.#frame]
    if (count) count.textContent = `${pad(this.#frame + 1)} / ${pad(frames.length)}`
    if (caption && frame) caption.textContent = frame.caption
    if (previous) previous.disabled = this.#frame === 0
    if (next) next.disabled = this.#frame === frames.length - 1
  }
}

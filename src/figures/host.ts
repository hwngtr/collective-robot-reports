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
  /* Original (editorial) or alternative (scene) rendering of this figure. */
  #alt = false
  #modeSwapTimer = 0
  #pendingAlt: boolean | null = null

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
    this.#mount()
  }

  disconnectedCallback() {
    if (this.#modeSwapTimer !== 0) window.clearTimeout(this.#modeSwapTimer)
    this.#modeSwapTimer = 0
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

    /* Original ↔ Alternative toggle. Both renderings consume the same
       controls and storyboard; only the paint differs. The choice is kept
       per figure in localStorage so a reader who prefers the scenes does
       not have to re-pick on every visit. */
    const modeToggle = spec.alt ? document.createElement('div') : null
    if (modeToggle && spec.alt) {
      const altSpec = spec.alt
      modeToggle.className = 'figure-mode-toggle'
      const inner = document.createElement('div')
      inner.className = 'figure-mode-toggle-inner'
      inner.setAttribute('role', 'group')
      inner.setAttribute('aria-label', 'Visualization style')
      const originalBtn = document.createElement('button')
      originalBtn.type = 'button'
      originalBtn.className = 'figure-mode-btn'
      originalBtn.textContent = 'Original'
      const altBtn = document.createElement('button')
      altBtn.type = 'button'
      altBtn.className = 'figure-mode-btn'
      altBtn.textContent = 'Alternative'
      inner.append(originalBtn, altBtn)
      modeToggle.appendChild(inner)
      try {
        this.#alt = globalThis.localStorage?.getItem(`collective-alt:${spec.id}`) === '1'
      } catch {
        this.#alt = false
      }
      const syncMode = () => {
        originalBtn.setAttribute('aria-pressed', String(!this.#alt))
        altBtn.setAttribute('aria-pressed', String(this.#alt))
        this.classList.toggle('is-alt', this.#alt)
        canvas.setAttribute(
          'aria-label',
          this.#alt
            ? `${altSpec.title}. ${this.#label || spec.summary}`
            : this.#label || spec.summary,
        )
      }
      const choose = (alt: boolean) => {
        if (alt === (this.#pendingAlt ?? this.#alt)) return
        this.#pendingAlt = alt
        try {
          globalThis.localStorage?.setItem(`collective-alt:${spec.id}`, alt ? '1' : '0')
        } catch {
          /* Private mode and friends: the toggle still works in-session. */
        }
        /* Bridge the scene swap with a short opacity dip so the two
           renderings do not teleport. Retargets on rapid toggles: the
           pending swap is replaced, opacity is already heading to 0. */
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          this.#alt = alt
          this.#pendingAlt = null
          syncMode()
          this.#figure?.redraw()
          return
        }
        canvas.style.opacity = '0'
        if (this.#modeSwapTimer !== 0) window.clearTimeout(this.#modeSwapTimer)
        this.#modeSwapTimer = window.setTimeout(() => {
          this.#modeSwapTimer = 0
          this.#pendingAlt = null
          this.#alt = alt
          syncMode()
          this.#figure?.redraw()
          canvas.style.opacity = '1'
        }, 120)
      }
      originalBtn.addEventListener('click', () => choose(false))
      altBtn.addEventListener('click', () => choose(true))
      syncMode()
    } else {
      this.#alt = false
      this.classList.remove('is-alt')
    }

    const frameState = () => {
      const frames = this.#compact ? undefined : spec.frames
      return { index: this.#frame, t: this.#displayT }
    }

    this.#figure = Plot.figure(canvas, {
      height: (cssWidth) =>
        spec.height ? spec.height(cssWidth) : Math.max(240, Math.min(420, cssWidth * 0.55)),
      draw: (g) =>
        (this.#alt && spec.alt ? spec.alt.draw : spec.draw)(
          { ctx: g.ctx, w: g.w, h: g.h, dpr: g.dpr, canvas: g.canvas },
          { ...paramsFromControls(controls), reveal: this.#reveal },
          frameState(),
        ),
    })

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
    if (modeToggle) parts.push(modeToggle)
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

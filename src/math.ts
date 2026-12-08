import { Schema } from 'effect'
import { CustomElement } from 'foldkit'
import katex from 'katex'

export const KatexMath = CustomElement.define({
  tag: 'katex-math',
  properties: { tex: Schema.String, display: Schema.Boolean },
  events: {},
})

export class KatexMathElement extends HTMLElement {
  #tex = ''
  #display = false

  get tex(): string {
    return this.#tex
  }

  set tex(value: string) {
    this.#tex = value
    this.#render()
  }

  get display(): boolean {
    return this.#display
  }

  set display(value: boolean) {
    this.#display = value
    this.#render()
  }

  connectedCallback() {
    this.#render()
  }

  #render() {
    if (this.#tex.length === 0) {
      return
    }

    katex.render(this.#tex, this, {
      displayMode: this.#display,
      throwOnError: false,
      output: 'html',
    })
  }
}

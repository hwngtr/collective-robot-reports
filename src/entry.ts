import 'katex/dist/katex.min.css'
import './styles.css'

import { Runtime } from 'foldkit'

import { Model, init, update, view } from './main'
import { Message } from './message'
import { FigureViewElement } from './figures/host'
import { KatexMathElement } from './math'
import { routeHash } from './route'

if (customElements.get('katex-math') === undefined) {
  customElements.define('katex-math', KatexMathElement)
}

if (customElements.get('figure-view') === undefined) {
  customElements.define('figure-view', FigureViewElement)
}

/* The router intercepts every anchor click, including the skip link's in-page
   hash. Handle that one first, move focus to the main landmark, and keep the
   router out of it. */
document.addEventListener(
  'click',
  (event) => {
    const target = event.target
    if (!(target instanceof Element)) {
      return
    }
    if (target.closest('a[href="#main-content"]') === null) {
      return
    }
    const main = document.getElementById('main-content')
    if (main === null) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    main.focus()
  },
  true,
)

const application = Runtime.makeApplication({
  Model,
  init,
  update,
  view,
  container: document.getElementById('root'),
  routing: {
    onUrlRequest: (request) => Message.ClickedLink({ request }),
    onUrlChange: (url) => Message.ChangedUrl({ url }),
  },
  /* Only route changes animate: a crossfade between two pages, never between
     two states of one figure. */
  viewTransition: ({ previousModel, model }) =>
    routeHash(previousModel.route) !== routeHash(model.route),
  devTools: { Message },
})

Runtime.run(application)

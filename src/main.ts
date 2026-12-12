import { Effect, Option, Schema } from 'effect'
import { Command, Runtime, type Update } from 'foldkit'
import type { Document, HtmlBuilder } from 'foldkit/html'
import { openUrl, pushUrl, UrlRequest } from 'foldkit/navigation'
import { Url, toString as urlToString } from 'foldkit/url'

import { findArticle } from './content'
import { Message } from './message'
import { AppRoute, parseHash, routeHash } from './route'
import { view as pageView } from './view'

// MODEL

export const Model = Schema.Struct({ route: AppRoute, theme: Schema.Literals(['dark', 'light']) })
export type Model = typeof Model.Type

// COMMAND

export const PushUrl = Command.define('PushUrl', {
  args: { url: Url },
  messages: [Message.CompletedPushUrl],
  execute: ({ url }) =>
    Effect.map(
      pushUrl(urlToString(url)),
      () => Message.CompletedPushUrl(),
    ),
})

export const OpenExternal = Command.define('OpenExternal', {
  args: { href: Schema.String },
  messages: [Message.CompletedOpenExternal],
  execute: ({ href }) => Effect.map(openUrl(href), () => Message.CompletedOpenExternal()),
})

/* A report opens at its masthead, not wherever the previous one was left:
   the reader arrives from the end of the last report, so the browser would
   otherwise keep that scroll position. */
export const ScrollToTop = Command.define('ScrollToTop', {
  args: {},
  messages: [Message.CompletedScrollToTop],
  execute: () =>
    Effect.map(
      Effect.sync(() => window.scrollTo(0, 0)),
      () => Message.CompletedScrollToTop(),
    ),
})

/* Persisting the theme is a side effect, so it rides a Command like every
   other effect: flip the attribute, store the choice, retarget the browser
   chrome colour, and tell any mounted figures to repaint in the other
   palette. */
export const SetTheme = Command.define('SetTheme', {
  args: { theme: Schema.Literals(['dark', 'light']) },
  messages: [Message.CompletedSetTheme],
  execute: ({ theme }) =>
    Effect.map(
      Effect.sync(() => {
        const flip = () => {
          document.documentElement.dataset.theme = theme
          try {
            localStorage.setItem('collective-robot-theme', theme)
          } catch {
            /* Private mode: the toggle still works for this session. */
          }
          document
            .querySelector('meta[name="theme-color"]')
            ?.setAttribute('content', theme === 'dark' ? '#000000' : '#FEFEFA')
          window.dispatchEvent(new CustomEvent('collective-robot:theme'))
        }
        /* State changes on the click, never when an animation ends: flip
           synchronously, then animate. A second click inside a 100ms
           timeout used to compute its target from the not-yet-flipped DOM,
           collapsing two toggles into one. */
        flip()
        const app = document.querySelector('.app')
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        if (app instanceof HTMLElement && !reduce) {
          /* Occasional action, purpose: prevent a jarring change. A short
             fade-up covers the ground inverting underneath; a rapid
             re-click cancels and retargets from the current opacity. */
          const from = Number.parseFloat(window.getComputedStyle(app).opacity)
          const startOpacity = Number.isFinite(from) && from < 0.99 ? from : 0.35
          app.getAnimations().forEach((animation) => animation.cancel())
          app.animate(
            [{ opacity: startOpacity }, { opacity: 1 }],
            { duration: 180, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
          )
        }
      }),
      () => Message.CompletedSetTheme(),
    ),
})

/* True for a move between reports (or to the index); a hash that only names
   an element inside the current page is not a page change. */
const isReportRoute = (route: AppRoute): boolean =>
  AppRoute.match(route, {
    Home: () => true,
    Article: ({ slug }) => Option.isSome(findArticle(slug)),
  })

// UPDATE

export const update = (model: Model, message: Message): Update.Return<Model, Message> =>
  Message.match<Update.Return<Model, Message>>(message, {
    ClickedLink: ({ request }) =>
      UrlRequest.match(request, {
        Internal: ({ url }) => ({ model, commands: [PushUrl({ url })] }),
        External: ({ href }) => ({ model, commands: [OpenExternal({ href })] }),
      }),
    ChangedUrl: ({ url }) => {
      const route = parseHash(Option.getOrElse(url.hash, () => ''))
      const moved = routeHash(route) !== routeHash(model.route) && isReportRoute(route)
      return {
        model: { route, theme: model.theme },
        commands: moved ? [ScrollToTop({})] : [],
      }
    },
    CompletedPushUrl: () => ({ model }),
    CompletedOpenExternal: () => ({ model }),
    CompletedScrollToTop: () => ({ model }),
    CompletedSetTheme: () => ({ model }),
    ToggledTheme: () => {
      const theme = model.theme === 'dark' ? 'light' : 'dark'
      return { model: { ...model, theme }, commands: [SetTheme({ theme })] }
    },
  })

// INIT

export const init: Runtime.RoutingApplicationInit<Model, Message> = (url) => ({
  model: {
    route: parseHash(Option.getOrElse(url.hash, () => '')),
    theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  },
})

export const view = (model: Model, h: HtmlBuilder<Message>): Document =>
  pageView(model.route, model.theme, h)

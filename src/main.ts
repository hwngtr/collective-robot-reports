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

export const Model = Schema.Struct({ route: AppRoute })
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
        model: { route },
        commands: moved ? [ScrollToTop({})] : [],
      }
    },
    CompletedPushUrl: () => ({ model }),
    CompletedOpenExternal: () => ({ model }),
    CompletedScrollToTop: () => ({ model }),
  })

// INIT

export const init: Runtime.RoutingApplicationInit<Model, Message> = (url) => ({
  model: { route: parseHash(Option.getOrElse(url.hash, () => '')) },
})

export const view = (model: Model, h: HtmlBuilder<Message>): Document =>
  pageView(model.route, h)

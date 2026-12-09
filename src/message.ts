import { defineMessageUnion } from 'foldkit/message'
import { UrlRequest } from 'foldkit/navigation'
import { Url } from 'foldkit/url'

export const Message = defineMessageUnion({
  ClickedLink: { request: UrlRequest },
  ChangedUrl: { url: Url },
  CompletedPushUrl: {},
  CompletedOpenExternal: {},
  CompletedScrollToTop: {},
  ToggledTheme: {},
  CompletedSetTheme: {},
})

export type Message = typeof Message.Type

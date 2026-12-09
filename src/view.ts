import { Option } from 'effect'
import type { Document, Html, HtmlBuilder } from 'foldkit/html'

import { allArticles, findArticle } from './content'
import { Block, type Article, type Section } from './content/types'
import { FigureView } from './figures/host'
import { ReportFiltersView } from './filters'
import { Message } from './message'
import { KatexMath } from './math'
import { AppRoute, routeHash } from './route'

const SITE_NAME = 'Collective Robot VGU'

/* Two-digit numerals are the reader's visual coordinate system: they order the
   index, the article metadata and every section heading. */
const numeral = (value: number): string => String(value).padStart(2, '0')

const figureCount = (article: Article): number =>
  article.sections.reduce(
    (total, section) =>
      total +
      section.blocks.filter(
        (block) => Block.guards.Figure(block) || Block.guards.FormulaPlot(block),
      ).length,
    0,
  )

const articleNumber = (article: Article): number =>
  allArticles.findIndex((entry) => entry.slug === article.slug) + 1

/* MASTHEAD */

const mastheadView = (route: AppRoute, h: HtmlBuilder<Message>): Html =>
  h.header(
    [h.Class('masthead')],
    [
      h.div(
        [h.Class('masthead-inner shell')],
        [
          h.a(
            [
              h.Class('wordmark'),
              h.Href('#/'),
              ...(AppRoute.guards.Home(route) ? [h.AriaCurrent('page')] : []),
            ],
            [SITE_NAME],
          ),
          h.p([h.Class('masthead-note')], ['Research reports from the lecture notes']),
        ],
      ),
    ],
  )

/* FOOTER */

const footerView = (h: HtmlBuilder<Message>): Html =>
  h.footer(
    [h.Class('footer')],
    [
      h.div(
        [h.Class('footer-inner shell')],
        [
          h.p(
            [h.Class('footer-note')],
            [
              'Four reports. Built from 16 lecture PDFs, 730 pages, and the study layer that follows them.',
            ],
          ),
          h.p([h.Class('footer-meta')], [SITE_NAME]),
        ],
      ),
    ],
  )

/* INDEX */

const indexView = (h: HtmlBuilder<Message>): Html =>
  h.section(
    [h.Class('index')],
    [
      h.header(
        [h.Class('index-header')],
        [
          h.h1([h.Class('index-title')], ['Research reports']),
          h.p(
            [h.Class('index-lede')],
            [
              'Four written reports on mobile robots, localisation and collective behaviour. Each one starts from a claim and shows the mechanism behind it.',
            ],
          ),
        ],
      ),
      ReportFiltersView.withMessage(h)([]),
      h.nav(
        [h.Class('index-nav'), h.AriaLabel('Reports')],
        [
          h.ol(
            [h.Class('index-list')],
            allArticles.map((article, position) =>
              h.li(
                [h.Class('index-item'), h.DataAttribute('minutes', String(article.readMinutes))],
                [
                  h.a(
                    [
                      h.Class('index-link'),
                      h.Href(routeHash(AppRoute.Article({ slug: article.slug }))),
                    ],
                    [
                      h.span([h.Class('index-number')], [numeral(position + 1)]),
                      h.span(
                        [h.Class('index-body')],
                        [
                          h.span([h.Class('index-link-title')], [article.title]),
                          h.span([h.Class('index-dek'), h.Title(article.subtitle)], [
                            article.subtitle,
                          ]),
                        ],
                      ),
                      h.span([h.Class('index-time')], [`${article.readMinutes} min`]),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    ],
  )

/* ARTICLE */

const notFoundView = (slug: string, h: HtmlBuilder<Message>): Html =>
  h.section(
    [h.Class('not-found')],
    [
      h.h1([h.Class('not-found-title')], ['Report not found']),
      h.p(
        [h.Class('not-found-text')],
        ['No report lives at ', h.span([h.Class('not-found-slug')], [slug]), '.'],
      ),
      h.a([h.Class('not-found-link'), h.Href('#/')], ['Return to the index']),
    ],
  )

const articleView = (article: Article, h: HtmlBuilder<Message>): Html => {
  const figures = figureCount(article)
  const meta = [
    `Report ${numeral(articleNumber(article))}`,
    `${article.readMinutes} min read`,
    `${article.sections.length} sections`,
    ...(figures > 0 ? [`${figures} figures`] : []),
  ]

  return h.article(
    [h.Class('article')],
    [
      h.header(
        [h.Class('article-header')],
        [
          h.a([h.Class('back-link'), h.Href('#/')], ['Index']),
          h.h1([h.Class('article-title')], [article.title]),
          h.p([h.Class('article-subtitle')], richText(article.subtitle, h)),
          h.p(
            [h.Class('article-meta')],
            meta.map((item) => h.span([], [item])),
          ),
          h.div(
            [h.Class('article-abstract')],
            [
              h.p([h.Class('article-abstract-label')], ['Abstract']),
              h.p([h.Class('article-abstract-text')], richText(article.abstract, h)),
            ],
          ),
        ],
      ),
      ...article.sections.map((section, position) => sectionView(section, position, h)),
      nextReportView(article, h),
    ],
  )
}

/* The end of a report is also the way into the next one: 01 to 02 to 03 to 04.
   The last report points back at the index instead of looping. */
const nextReportView = (article: Article, h: HtmlBuilder<Message>): Html => {
  const position = articleNumber(article)
  const next = allArticles[position]
  const href = next ? routeHash(AppRoute.Article({ slug: next.slug })) : '#/'
  return h.a(
    [h.Class('next-report'), h.Href(href)],
    [
      h.span([h.Class('next-report-label')], [next ? 'Next report' : 'Index']),
      h.span(
        [h.Class('next-report-body')],
        [
          ...(next ? [h.span([h.Class('next-report-number')], [numeral(position + 1)])] : []),
          h.span([h.Class('next-report-title')], [next ? next.title : 'Back to all reports']),
        ],
      ),
      h.span([h.Class('next-report-arrow'), h.AriaHidden(true)], ['\u2192']),
    ],
  )
}

const sectionView = (
  section: Section,
  position: number,
  h: HtmlBuilder<Message>,
): Html =>
  h.section(
    [h.Id(section.id), h.Class('section')],
    [
      h.h2(
        [h.Class('section-title')],
        [
          h.span([h.Class('section-number'), h.AriaHidden(true)], [numeral(position + 1)]),
          ...richText(section.title, h),
        ],
      ),
      ...section.blocks.map((block) => blockView(block, h)),
    ],
  )

/* PROSE */

const inlineMath = (tex: string, h: HtmlBuilder<Message>): Html => {
  const math = KatexMath.withMessage(h)

  return math([math.Tex(tex), math.Display(false)])
}

/* Article prose carries inline maths as $...$. Split the string so each
   segment renders as text or as a KaTeX element instead of a literal dollar. */
const richText = (text: string, h: HtmlBuilder<Message>): ReadonlyArray<string | Html> =>
  text
    .split(/(\$[^$]+\$)/g)
    .map((part) =>
      part.length > 2 && part.startsWith('$') && part.endsWith('$')
        ? inlineMath(part.slice(1, -1), h)
        : part,
    )

const blockView = (block: Block, h: HtmlBuilder<Message>): Html =>
  Block.match<Html>(block, {
    Paragraph: ({ text }) => h.p([h.Class('prose')], richText(text, h)),
    Heading: ({ level, text }) =>
      level <= 2
        ? h.h3([h.Class('subheading')], richText(text, h))
        : h.h4([h.Class('subheading subheading-minor')], richText(text, h)),
    Math: ({ tex, display }) => {
      const math = KatexMath.withMessage(h)
      const bare = tex.trim().replace(/^\$\$?/, '').replace(/\$\$?$/, '')

      return h.div(
        [h.Class(display ? 'math math-display' : 'math math-inline')],
        [math([math.Tex(bare), math.Display(display)])],
      )
    },
    List: ({ ordered, items }) => {
      const itemViews = items.map((item) => h.li([], richText(item, h)))

      return ordered
        ? h.ol([h.Class('prose-list')], itemViews)
        : h.ul([h.Class('prose-list')], itemViews)
    },
    Callout: ({ tone, title, text }) =>
      h.aside(
        [h.Class(`callout callout-${tone === 'Caution' ? 'caution' : 'note'}`)],
        [
          h.p([h.Class('callout-title')], richText(title, h)),
          h.p([h.Class('callout-text')], richText(text, h)),
        ],
      ),
    Figure: ({ figureId, caption, description }) => {
      const figure = FigureView.withMessage(h)

      return h.figure(
        [h.Class('figure')],
        [
          h.div(
            [h.Class('figure-stage')],
            [figure([figure.FigureId(figureId), figure.Label(description)])],
          ),
          h.figcaption([h.Class('figure-caption')], richText(caption, h)),
        ],
      )
    },
    FormulaPlot: ({ tex, figureId, caption }) => {
      const figure = FigureView.withMessage(h)
      const math = KatexMath.withMessage(h)
      const bare = tex.trim().replace(/^\$\$?/, '').replace(/\$\$?$/, '')

      return h.figure(
        [h.Class('formula-figure')],
        [
          h.div(
            [h.Class('formula-row')],
            [
              h.div(
                [h.Class('formula-tex')],
                [math([math.Tex(bare), math.Display(true)])],
              ),
              h.div(
                [h.Class('formula-plot')],
                [
                  figure([
                    figure.FigureId(figureId),
                    figure.Label(''),
                    figure.Compact(true),
                  ]),
                ],
              ),
            ],
          ),
          h.figcaption([h.Class('formula-caption')], richText(caption, h)),
        ],
      )
    },
  })

/* PAGE */

export const view = (route: AppRoute, h: HtmlBuilder<Message>): Document => {
  const page = AppRoute.match(route, {
    Home: () => indexView(h),
    Article: ({ slug }) =>
      Option.match(findArticle(slug), {
        onNone: () => notFoundView(slug, h),
        onSome: (article) => articleView(article, h),
      }),
  })

  const title = AppRoute.match(route, {
    Home: () => `${SITE_NAME} | Research Reports`,
    Article: ({ slug }) =>
      Option.match(findArticle(slug), {
        onNone: () => `Report not found | ${SITE_NAME}`,
        onSome: (article) => `${article.title} | ${SITE_NAME}`,
      }),
  })

  return {
    title,
    lang: 'en',
    body: h.div(
      [h.Class('app')],
      [
        h.a([h.Class('skip-link'), h.Href('#main-content')], ['Skip to content']),
        mastheadView(route, h),
        h.main([h.Id('main-content'), h.Tabindex(-1), h.Class('main shell')], [page]),
        footerView(h),
      ],
    ),
  }
}

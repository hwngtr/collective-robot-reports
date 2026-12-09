/* DEV-ONLY worst-case fixture for /break-ui. Activated by ?data=worst|empty|one
 * in development builds only (import.meta.env.DEV gate in entry.ts); never
 * ships to production. Mutates the article data at the same boundary the
 * real content enters through — components are never edited to fake a break. */

import { allArticles, type Article } from './content'

type Stage = 'worst' | 'empty' | 'one'

const LONG_WORD = 'Rindfleischetikettierungsüberwachungsaufgabenübertragungsgesetz'
const LONG_URL = 'https://example.com/reports/appendix-a/very-long-url-path-that-keeps-going-and-going-with-appendices.pdf'

type MutableArticle = {
  title: string
  subtitle: string
  abstract: string
  readMinutes: number
  sections: Array<{ title: string; blocks: Array<Record<string, unknown>> }>
}

const clone = (article: Article): MutableArticle =>
  JSON.parse(JSON.stringify(article)) as MutableArticle

const worstCase = (): ReadonlyArray<Article> => {
  const copies = allArticles.map(clone)
  const [a, b, c, d] = copies
  if (a) {
    a.title = 'A Very Long Collaborative Omnidirectional Mobile Robot Navigation Optimisation Strategy for Dynamic Environments'
    a.subtitle = LONG_WORD + ' — turning, slipping and sensing on two wheels.'
    a.abstract = 'Full data at ' + LONG_URL + ' plus the usual introduction that goes on and on about differential drive kinematics and why wheels cannot slide sideways.'
    a.readMinutes = 0
    const s0 = a.sections[0]
    if (s0) s0.title = LONG_WORD
    for (const section of a.sections) {
      for (const block of section.blocks) {
        const rec = block as unknown as Record<string, unknown>
        if (typeof rec.caption === 'string') {
          rec.caption = 'Figure data: ' + LONG_URL + ' — the full caption with every implementation detail a reader could ever need to reproduce this exact arc.'
        }
      }
    }
  }
  if (b) {
    b.subtitle = 'Full appendix at ' + LONG_URL + ' for every figure in this report.'
    b.readMinutes = 1
  }
  if (c) {
    c.title = '🐜 Ñoël — Ätherische Öle, 集体行为 und μ-Urnmodelle'
    c.readMinutes = 1440
  }
  if (d) {
    d.title = 'Adaptive Aggregation and Bio-Hybrid Control of Cyborg Insect Swarms with Pheromone-Mediated Shelter Selection Under Bright and Dark Conditions'
    d.subtitle = 'A long subtitle that keeps going with additional clauses about cockroaches, robots, odour coupling beta and shelter capacity in order to stress the truncation behaviour of the index list at narrow widths.'
  }
  return copies as unknown as ReadonlyArray<Article>
}

const barButton = (label: string, stage: string, active: boolean): HTMLButtonElement => {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.textContent = label
  btn.setAttribute('aria-pressed', String(active))
  btn.style.cssText =
    'font:12px system-ui;padding:6px 10px;border:0;border-radius:999px;cursor:pointer;' +
    (active ? 'background:#fff;color:#111;' : 'background:transparent;color:rgba(255,255,255,.75);')
  btn.addEventListener('click', () => {
    const url = new URL(location.href)
    if (stage === 'demo') url.searchParams.delete('data')
    else url.searchParams.set('data', stage)
    location.href = url.toString()
  })
  return btn
}

export const applyWorstCase = (stage: Stage): void => {
  const list = allArticles as Article[]
  if (stage === 'empty') {
    list.splice(0, list.length)
  } else if (stage === 'one') {
    list.splice(1)
  } else {
    list.splice(0, list.length, ...worstCase())
  }
  const bar = document.createElement('nav')
  bar.setAttribute('aria-label', 'Worst-case data toggle (development only)')
  bar.style.cssText =
    'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483647;' +
    'display:flex;gap:2px;padding:4px;border-radius:999px;background:rgba(10,10,10,.85);' +
    "font-family:system-ui;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.25);white-space:nowrap;max-width:96vw;overflow-x:auto;justify-content:center"
  bar.append(
    barButton('Demo data', 'demo', false),
    barButton('Worst case', 'worst', stage === 'worst'),
    barButton('Empty', 'empty', stage === 'empty'),
    barButton('One', 'one', stage === 'one'),
  )
  document.body.appendChild(bar)
}
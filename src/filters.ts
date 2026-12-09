/* Report filters for the index. React island (Base UI Drawer) mounted into
 * a placeholder rendered by the Foldkit home view. Owns filter state and
 * toggles visibility on the index items already in the DOM. Desktop:
 * inline bar. Under 40rem: bottom drawer with the same controls. */

import * as React from 'react'
import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { Drawer } from '@base-ui/react/drawer'
import { CustomElement } from 'foldkit'

const e = React.createElement

type Item = Readonly<{ node: HTMLElement; minutes: number; haystack: string }>

const TIME_OPTIONS: ReadonlyArray<Readonly<{ label: string; value: number }>> = [
  { label: 'Any length', value: 0 },
  { label: '\u2264 10 min', value: 10 },
  { label: '\u2264 12 min', value: 12 },
]

const countText = (visible: number, total: number): string =>
  visible + ' of ' + total + (total === 1 ? ' report' : ' reports')

const collectItems = (): ReadonlyArray<Item> =>
  Array.from(document.querySelectorAll<HTMLElement>('.index-item')).map((node) => ({
    node,
    minutes: Number.parseInt(node.dataset.minutes ?? '999', 10) || 999,
    haystack: (node.textContent ?? '').toLowerCase(),
  }))

type ControlsProps = Readonly<{
  query: string
  maxMinutes: number
  onQuery: (value: string) => void
  onMaxMinutes: (value: number) => void
  idPrefix: string
}>

const FilterControls = ({ query, maxMinutes, onQuery, onMaxMinutes, idPrefix }: ControlsProps) =>
  e('div', { className: 'rfl-controls', 'data-base-ui-swipe-ignore': true }, [
    e('label', { key: 'q', className: 'rfl-field', htmlFor: idPrefix + '-query' }, [
      e('span', { key: 'l', className: 'rfl-label' }, 'Search reports'),
      e('input', {
        key: 'i',
        id: idPrefix + '-query',
        className: 'rfl-input',
        type: 'search',
        value: query,
        placeholder: 'Title, topic, keyword\u2026',
        autoComplete: 'off',
        enterKeyHint: 'search',
        inputMode: 'search',
        onChange: (event: React.ChangeEvent<HTMLInputElement>) => onQuery(event.target.value),
      }),
    ]),
    e('fieldset', { key: 't', className: 'rfl-field rfl-time' }, [
      e('legend', { key: 'l', className: 'rfl-label' }, 'Reading time'),
      e('div', { key: 'o', className: 'rfl-segmented', role: 'radiogroup', 'aria-label': 'Maximum reading time' },
        TIME_OPTIONS.map((option) =>
          e('button', {
            key: option.value,
            type: 'button',
            role: 'radio',
            'aria-checked': maxMinutes === option.value,
            className: 'rfl-seg',
            onClick: () => onMaxMinutes(option.value),
          }, option.label),
        ),
      ),
    ]),
  ])
const ReportFilters = () => {
  const [items, setItems] = React.useState<ReadonlyArray<Item>>([])
  const [query, setQuery] = React.useState('')
  const [maxMinutes, setMaxMinutes] = React.useState(0)
  const [open, setOpen] = React.useState(false)

  React.useLayoutEffect(() => {
    const collected = collectItems()
    setItems(collected)
    return () => {
      collected.forEach((item) => {
        item.node.hidden = false
      })
    }
  }, [])

  const visibleCount = React.useMemo(() => {
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean)
    let count = 0
    items.forEach((item) => {
      const matchesQuery = tokens.every((token) => item.haystack.includes(token))
      const matchesTime = maxMinutes === 0 || item.minutes <= maxMinutes
      const show = matchesQuery && matchesTime
      item.node.hidden = !show
      if (show) count += 1
    })
    return count
  }, [items, query, maxMinutes])

  const activeCount = (query.trim() !== '' ? 1 : 0) + (maxMinutes !== 0 ? 1 : 0)
  const clear = () => {
    setQuery('')
    setMaxMinutes(0)
  }
  const controls = (idPrefix: string) =>
    e(FilterControls, {
      key: idPrefix,
      query,
      maxMinutes,
      onQuery: setQuery,
      onMaxMinutes: setMaxMinutes,
      idPrefix,
    })

  return e('div', { className: 'rfl' }, [
    e('div', { key: 'bar', className: 'rfl-bar' }, [
      controls('bar'),
      e('div', { key: 'meta', className: 'rfl-meta' }, [
        e('span', { key: 'c', className: 'rfl-count', 'aria-live': 'polite' },
          items.length > 0 ? countText(visibleCount, items.length) : ''),
        activeCount > 0
          ? e('button', { key: 'x', type: 'button', className: 'rfl-clear', onClick: clear }, 'Clear')
          : null,
      ]),
    ]),
    e('div', { key: 'mob', className: 'rfl-mobile-row' }, [
      e(Drawer.Root, { key: 'root', open, onOpenChange: (next: boolean) => setOpen(next) }, [
        e(Drawer.Trigger, { key: 'trig', className: 'rfl-trigger' }, [
          'Filters',
          activeCount > 0
            ? e('span', { key: 'b', className: 'rfl-badge', 'aria-label': activeCount + ' active' }, String(activeCount))
            : null,
        ]),
        e(Drawer.Portal, { key: 'portal' }, [
          e(Drawer.Backdrop, { key: 'bd', className: 'rfl-backdrop' }),
          e(Drawer.Viewport, { key: 'vp', className: 'rfl-viewport' }, [
            e(Drawer.Popup, { key: 'pop', className: 'rfl-popup' }, [
              e('div', { key: 'handle', className: 'rfl-handle', 'aria-hidden': 'true' }),
              e(Drawer.Title, { key: 'title', className: 'rfl-drawer-title' }, 'Filter reports'),
              e(Drawer.Description, { key: 'desc', className: 'rfl-drawer-desc' },
                'Search by title or topic, or limit the reading time. Filters apply as you type.'),
              controls('drawer'),
              e('div', { key: 'foot', className: 'rfl-drawer-foot', 'data-base-ui-swipe-ignore': true }, [
                e('button', {
                  key: 'clear', type: 'button', className: 'rfl-drawer-clear',
                  onClick: clear, disabled: activeCount === 0,
                }, 'Clear all'),
                e(Drawer.Close, { key: 'done', className: 'rfl-drawer-done' }, 'Done'),
              ]),
            ]),
          ]),
        ]),
      ]),
      e('span', { key: 'c', className: 'rfl-count' },
        items.length > 0 ? countText(visibleCount, items.length) : ''),
    ]),
    items.length === 0 || visibleCount === 0
      ? e('p', { key: 'empty', className: 'rfl-empty' },
          items.length === 0
            ? 'No reports yet.'
            : [
                'No reports match those filters. ',
                e('button', { key: 'x', type: 'button', className: 'rfl-clear', onClick: clear }, 'Clear filters'),
              ])
      : null,
  ])
}

export const ReportFiltersView = CustomElement.define({
  tag: 'report-filters',
  properties: {},
  events: {},
})

export class ReportFiltersElement extends HTMLElement {
  #root: Root | null = null

  connectedCallback(): void {
    this.#root = createRoot(this)
    const root = this.#root
    flushSync(() => {
      root.render(e(ReportFilters, null))
    })
  }

  disconnectedCallback(): void {
    this.#root?.unmount()
    this.#root = null
  }
}
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { cx } from './cx'

export interface TabItem {
  id: string
  label: string
  panel: ReactNode
}

export interface TabsProps {
  /** Accessible name for the tablist. */
  label: string
  tabs: TabItem[]
  value: string
  onChange: (id: string) => void
}

/**
 * WAI-ARIA tabs with automatic activation: arrow keys / Home / End move focus and
 * select; only the selected tab is in the tab order. Only the active panel is rendered.
 */
export function Tabs({ label, tabs, value, onChange }: TabsProps) {
  const baseId = useId()
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  const active = tabs.find((t) => t.id === value) ?? tabs[0]

  function onKeyDown(e: KeyboardEvent, index: number) {
    let target: number
    switch (e.key) {
      case 'ArrowRight':
        target = (index + 1) % tabs.length
        break
      case 'ArrowLeft':
        target = (index - 1 + tabs.length) % tabs.length
        break
      case 'Home':
        target = 0
        break
      case 'End':
        target = tabs.length - 1
        break
      default:
        return
    }
    e.preventDefault()
    onChange(tabs[target].id)
    refs.current[tabs[target].id]?.focus()
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label={label}
        className="flex gap-1 overflow-x-auto border-b border-line"
      >
        {tabs.map((tab, i) => {
          const selected = tab.id === active.id
          return (
            <button
              key={tab.id}
              ref={(el) => {
                refs.current[tab.id] = el
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={selected ? `${baseId}-panel` : undefined}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(tab.id)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={cx(
                '-mb-px whitespace-nowrap rounded-t-lg border-b-2 px-4 py-2 font-semibold',
                selected
                  ? 'border-primary text-primary'
                  : 'border-transparent text-ink-soft hover:bg-cream-dark',
              )}
            >
              {tab.label}
            </button>
          )
        })}
      </div>
      <div
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={`${baseId}-tab-${active.id}`}
        tabIndex={0}
        className="pt-5"
      >
        {active.panel}
      </div>
    </div>
  )
}

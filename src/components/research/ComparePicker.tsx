/**
 * Searchable multi-select for comparison episodes (replaces the checkbox wall).
 * Same limit and behavior as before: up to `max` episodes, target excluded.
 */

import { useMemo, useState } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui'
import type { EpisodesResponse } from '../../lib/api'
import { lossPct, selectCls } from './ui'

type Ep = EpisodesResponse['episodes'][number]

export function ComparePicker({
  episodes,
  targetId,
  selected,
  max,
  onChange,
}: {
  episodes: Ep[]
  targetId: string
  selected: string[]
  max: number
  onChange: (ids: string[]) => void
}) {
  const [q, setQ] = useState('')
  const options = useMemo(
    () =>
      episodes
        .filter((e) => e.id !== targetId)
        .slice()
        .reverse() // newest first
        .filter((e) => !q || `${e.peakDate} ${e.status} ${e.maxSeverity}`.toLowerCase().includes(q.toLowerCase())),
    [episodes, targetId, q],
  )
  const full = selected.length >= max
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])

  return (
    <Popover>
      <PopoverTrigger className={`${selectCls} flex w-full items-center justify-between gap-2 text-left`} aria-label="Comparison episodes">
        <span className="truncate">
          {selected.length === 0 ? 'None selected' : `${selected.length} episode${selected.length > 1 ? 's' : ''}`}
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
      </PopoverTrigger>
      <PopoverContent className="w-80 rounded-lg p-2">
        <div className="mb-2 flex items-center gap-2">
          <input
            autoFocus
            aria-label="Search episodes by year or severity"
            placeholder="Search: 2000, crisis, open…"
            className={`${selectCls} w-full`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {selected.length > 0 && (
            <button type="button" className="whitespace-nowrap text-xs text-primary hover:underline" onClick={() => onChange([])}>
              Clear
            </button>
          )}
        </div>
        <p className="mb-1 px-1 text-[11px] text-muted-foreground">
          {selected.length}/{max} selected · newest first
        </p>
        <ul className="max-h-72 overflow-y-auto pr-1" role="listbox" aria-multiselectable="true" aria-label="Episodes">
          {options.length === 0 && <li className="px-2 py-3 text-xs text-muted-foreground">No episodes match “{q}”.</li>}
          {options.map((e) => {
            const checked = selected.includes(e.id)
            const disabled = !checked && full
            return (
              <li key={e.id}>
                <label
                  className={`flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs tabular-nums hover:bg-accent ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}
                >
                  <input type="checkbox" checked={checked} disabled={disabled} onChange={() => toggle(e.id)} className="accent-[#6BA7FF]" />
                  <span className="w-20 text-foreground">{e.peakDate}</span>
                  <span className="w-14 text-right text-negative">{lossPct(e.peakToLowLoss, 0)}</span>
                  <span className="text-muted-foreground">{e.status === 'open' ? 'open' : e.maxSeverity}</span>
                </label>
              </li>
            )
          })}
        </ul>
      </PopoverContent>
    </Popover>
  )
}

/** Removable chips for the current comparison set. */
export function CompareChips({ selected, onRemove }: { selected: string[]; onRemove: (id: string) => void }) {
  if (selected.length === 0) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {selected.map((id) => (
        <span key={id} className="inline-flex items-center gap-1 rounded border border-border bg-secondary px-1.5 py-0.5 text-[11px] tabular-nums">
          {id.split(':').pop()}
          <button type="button" aria-label={`Remove ${id.split(':').pop()}`} className="text-muted-foreground hover:text-foreground" onClick={() => onRemove(id)}>
            <X className="h-3 w-3" aria-hidden />
          </button>
        </span>
      ))}
    </div>
  )
}

/** Result panels for the research dashboard. Presentation only — all values come from the API. */

import { Check, Plus } from 'lucide-react'
import type { AnalysisResponse } from '../../lib/api'
import { num } from '../../lib/api'
import { lineColor } from './NormalizedChart'
import { Badge, gainPct, lossPct, Panel } from './ui'

type Line = AnalysisResponse['lines'][number]

const th = 'sticky top-0 z-[1] bg-card px-2 py-1.5 text-left text-[11px] font-medium uppercase tracking-wide text-muted-foreground'
const thR = `${th} text-right`
const td = 'whitespace-nowrap px-2 py-1.5'
const tdR = `${td} text-right tabular-nums`

export function severityTone(sev: string): 'negative' | 'neutral' {
  return sev === 'normal' || sev === 'correction' ? 'neutral' : 'negative'
}

/* ── Similarity ranking ───────────────────────────────────────────── */

export function SimilarityPanel({
  data,
  comparing,
  canAdd,
  onToggle,
}: {
  data: AnalysisResponse
  comparing: string[]
  canAdd: boolean
  onToggle: (id: string) => void
}) {
  const eligible = data.similarity.results.filter((s) => s.eligible)
  const ineligible = data.similarity.results.filter((s) => !s.eligible)
  const w = data.similarity.weights
  return (
    <Panel title="Historical similarity" actions={eligible[0] && <span className="tabular-nums text-muted-foreground">H = {eligible[0].horizon} sessions</span>} className="flex min-h-0 flex-col" bodyClassName="flex min-h-0 flex-1 flex-col">
      <div data-testid="similarity" className="min-h-0 flex-1 overflow-y-auto">
        {eligible.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">
            No eligible candidates. A candidate needs a peak before the target and at least H ≥ {data.similarity.minHorizon} sessions of
            history after its own peak; the target also needs ≥ {data.similarity.minHorizon} observed sessions.
          </p>
        ) : (
          <ol className="divide-y divide-border">
            {eligible.map((s, rank) => {
              const on = comparing.includes(s.candidateId)
              return (
                <li key={s.candidateId} className="px-3 py-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="w-4 text-right tabular-nums text-muted-foreground">{rank + 1}</span>
                    <span className="flex-1 truncate text-foreground">{s.label}</span>
                    <span className="w-10 text-right font-semibold tabular-nums text-foreground">{s.score!.toFixed(1)}</span>
                    <button
                      type="button"
                      onClick={() => onToggle(s.candidateId)}
                      disabled={!on && !canAdd}
                      aria-pressed={on}
                      aria-label={on ? `Remove ${s.label} from chart` : `Add ${s.label} to chart`}
                      title={on ? 'Remove from chart' : canAdd ? 'Add to chart' : 'Comparison limit reached'}
                      className={`grid h-5 w-5 place-items-center rounded border ${on ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground hover:text-foreground'} disabled:opacity-40`}
                    >
                      {on ? <Check className="h-3 w-3" aria-hidden /> : <Plus className="h-3 w-3" aria-hidden />}
                    </button>
                  </div>
                  <div className="ml-6 mt-1 h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden>
                    <div className="h-full rounded-full bg-primary/80" style={{ width: `${Math.max(0, Math.min(100, s.score!))}%` }} />
                  </div>
                  <div className="ml-6 mt-1 flex gap-3 text-[10.5px] tabular-nums text-muted-foreground">
                    <span title="Mean absolute normalized path distance">path {s.d1!.toFixed(3)}</span>
                    <span title="Difference in peak-to-low loss">loss {s.d2!.toFixed(3)}</span>
                    <span title="Difference in return at H">last {s.d3!.toFixed(3)}</span>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
        {ineligible.length > 0 && (
          <details className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
            <summary className="cursor-pointer select-none">{ineligible.length} not ranked (N/A)</summary>
            <ul className="mt-1 space-y-0.5">
              {ineligible.map((s) => (
                <li key={s.candidateId}>
                  {s.label} — {s.reason}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      <p className="border-t border-border px-3 py-2 text-[10.5px] leading-snug text-muted-foreground">
        Score = 100 × max(0, 1 − D), D = {w.path}·path + {w.loss}·loss + {w.last}·last, compared on sessions 0..H only. A
        deterministic heuristic — not a probability or forecast.
      </p>
    </Panel>
  )
}

/* ── Episode metrics ──────────────────────────────────────────────── */

export function EpisodeMetricsPanel({ data }: { data: AnalysisResponse }) {
  return (
    <Panel title="Episode metrics" bodyClassName="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr>
            <th className={th}>Peak</th>
            <th className={th}>Status</th>
            <th className={thR}>Max loss</th>
            <th className={th}>Low</th>
            <th className={thR}>To low</th>
            <th className={th}>Recovery</th>
            <th className={thR}>Sessions</th>
            <th className={thR}>MDD</th>
            <th className={thR}>Vol</th>
            <th className={thR}>Rallies</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {data.lines.map((l: Line, i) => (
            <tr key={l.episodeId} className={l.isTarget ? 'bg-primary/5' : ''}>
              <td className={td}>
                <span className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: lineColor(i, l.isTarget) }} />
                <span className="tabular-nums">{l.episode.peakDate}</span>
                {l.isTarget && <span className="ml-1.5 text-primary">target</span>}
              </td>
              <td className={td}>
                {l.episode.kind === 'pullback' ? (
                  <Badge>pullback</Badge>
                ) : l.episode.status === 'open' ? (
                  <Badge tone="negative">open</Badge>
                ) : (
                  <Badge tone="positive">recovered</Badge>
                )}
              </td>
              <td className={`${tdR} text-negative`}>{lossPct(l.episode.peakToLowLoss)}</td>
              <td className={`${td} tabular-nums text-muted-foreground`}>{l.episode.lowDate}</td>
              <td className={tdR}>{l.episode.sessionsToLow}</td>
              <td className={`${td} tabular-nums text-muted-foreground`}>{l.episode.recoveryDate ?? '—'}</td>
              <td className={tdR}>{l.episode.sessionsToRecovery ?? l.episode.sessionsObserved}</td>
              <td className={`${tdR} text-negative`}>{lossPct(l.episode.maxDrawdown)}</td>
              <td className={tdR}>{l.episode.volatility === null ? 'N/A' : `${(l.episode.volatility * 100).toFixed(1)}%`}</td>
              <td className={tdR}>{l.rallySummary.confirmedCount}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-border px-3 py-1.5 text-[10.5px] text-muted-foreground">
        Sessions = peak → recovery, or peak → last observation for open episodes. Vol = annualized daily log-return volatility over the episode.
      </p>
    </Panel>
  )
}

/* ── Rallies ──────────────────────────────────────────────────────── */

export function RallyPanel({ data }: { data: AnalysisResponse }) {
  const target = data.lines.find((l) => l.isTarget)!
  const r = data.request.rallyThreshold
  return (
    <Panel
      title={`Rallies in target · ≥${r * 100}% threshold`}
      actions={<span className="tabular-nums text-muted-foreground">{target.rallySummary.confirmedCount} confirmed</span>}
      bodyClassName="max-h-80 overflow-auto"
    >
      {target.rallies.length === 0 ? (
        <p className="p-3 text-sm text-muted-foreground">
          No rally of {r * 100}% or more inside this episode. Try a lower threshold in Advanced settings.
        </p>
      ) : (
        <table className="w-full text-xs" data-testid="rallies">
          <thead>
            <tr>
              <th className={th}>Low</th>
              <th className={th}>High</th>
              <th className={thR}>Size</th>
              <th className={thR}>Sessions</th>
              <th className={thR}>From peak</th>
              <th className={thR} title="Fall from the previous high (episode peak or prior rally high) to this rally's low">Prior fall</th>
              <th className={thR} title="Fall from this rally's high to the next low (confirmed rallies only)">Next fall</th>
              <th className={th} title="Did a close below this rally's low come later in the episode?">New low?</th>
              <th className={th}>Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {target.rallies.map((x) => (
              <tr key={x.lowDate}>
                <td className={`${td} tabular-nums`}>
                  {x.lowDate} <span className="text-muted-foreground">{num(x.lowClose, 0)}</span>
                </td>
                <td className={`${td} tabular-nums`}>
                  {x.highDate} <span className="text-muted-foreground">{num(x.highClose, 0)}</span>
                </td>
                <td className={`${tdR} text-positive`}>{gainPct(x.amplitude)}</td>
                <td className={tdR}>{x.durationSessions}</td>
                <td className={tdR}>+{x.sessionsFromPeakToLow}</td>
                <td className={`${tdR} text-negative`}>{lossPct(-x.precedingDecline)}</td>
                <td className={`${tdR} text-negative`} title={x.nextLowDate ?? undefined}>
                  {x.subsequentDecline === null ? '—' : lossPct(-x.subsequentDecline)}
                </td>
                <td className={td}>{x.newLowFollows === null ? <span className="text-muted-foreground">not yet</span> : x.newLowFollows ? 'yes' : 'no'}</td>
                <td className={td}>
                  <Badge tone={x.status === 'confirmed' ? 'positive' : 'neutral'}>{x.status}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  )
}

/* ── Drawdown profile ─────────────────────────────────────────────── */

export function DrawdownProfilePanel({ data }: { data: AnalysisResponse }) {
  const levels = data.lines[0]?.profile.milestones.map((m) => m.level) ?? []
  const windows = data.lines[0]?.profile.worstRolling.map((w) => w.sessions) ?? []
  const bands = data.lines[0]?.profile.velocity ?? []
  return (
    <Panel title="Drawdown profile · how fast each decline unfolded" bodyClassName="overflow-x-auto">
      <table className="w-full text-xs" data-testid="drawdown-profile">
        <thead>
          <tr>
            <th className={th} rowSpan={2}>Peak</th>
            <th className={`${th} text-center`} colSpan={levels.length}>Sessions to drawdown</th>
            <th className={`${th} text-center`} colSpan={windows.length}>Worst rolling return</th>
            <th className={`${th} text-center`} colSpan={bands.length}>Speed (pp per session)</th>
          </tr>
          <tr>
            {levels.map((l) => <th key={l} className={thR}>−{Math.round(l * 100)}%</th>)}
            {windows.map((n) => <th key={n} className={thR}>{n}d</th>)}
            {bands.map((b) => <th key={b.to} className={thR}>{Math.round(b.from * 100)}–{Math.round(b.to * 100)}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {data.lines.map((l, i) => (
            <tr key={l.episodeId} className={l.isTarget ? 'bg-primary/5' : ''}>
              <td className={td}>
                <span className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: lineColor(i, l.isTarget) }} />
                <span className="tabular-nums">{l.episode.peakDate}</span>
                {l.isTarget && <span className="ml-1.5 text-primary">target</span>}
              </td>
              {l.profile.milestones.map((m) => (
                <td key={m.level} className={tdR} title={m.date ? `${m.date} (${m.calendarDays} calendar days)` : 'not reached (as of data end)'}>
                  {m.sessions ?? <span className="text-muted-foreground">—</span>}
                </td>
              ))}
              {l.profile.worstRolling.map((w) => (
                <td key={w.sessions} className={`${tdR} text-negative`} title={w.startDate ? `${w.startDate} → ${w.endDate}` : 'episode shorter than window'}>
                  {w.return === null ? '—' : `${(w.return * 100).toFixed(1)}%`}
                </td>
              ))}
              {l.profile.velocity.map((v, k) => {
                const acc = k > 0 ? l.profile.acceleration[k - 1].ratio : null
                return (
                  <td key={v.to} className={tdR} title={acc === null ? undefined : `${acc.toFixed(2)}× the previous band's speed`}>
                    {v.ppPerSession === null ? <span className="text-muted-foreground">—</span> : v.ppPerSession.toFixed(2)}
                    {acc !== null && <span className={acc > 1 ? 'ml-0.5 text-negative' : 'ml-0.5 text-positive'}>{acc > 1 ? '↑' : '↓'}</span>}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-border px-3 py-1.5 text-[10.5px] text-muted-foreground">
        Sessions from the peak to the first close at or below each level (— = not reached as of the data end). Worst rolling return = worst change over any n
        consecutive sessions inside the episode. Speed = drawdown percentage points per session inside each band; ↑/↓ = faster/slower than the previous band.
        Definitions: docs/METRICS.md.
      </p>
    </Panel>
  )
}

/* ── Macro events ─────────────────────────────────────────────────── */

export function EventsPanel({ data }: { data: AnalysisResponse }) {
  const from = data.lines.flatMap((l) => l.points.slice(0, 1).map((p) => p.date)).sort()[0]
  const to = data.lines.flatMap((l) => l.points.slice(-1).map((p) => p.date)).sort().at(-1)
  return (
    <Panel title="Macro events in displayed windows" actions={<span className="text-muted-foreground">{data.events.length}</span>} bodyClassName="max-h-96 overflow-y-auto">
      {data.events.length === 0 ? (
        <div className="p-3 text-sm text-muted-foreground">
          <p>No curated events fall inside the displayed windows{from && to ? ` (${from} → ${to})` : ''}.</p>
          <p className="mt-1 text-xs">
            The event set is small and hand-verified (12 Fed and BOJ announcements, 2001–2025). Widen the window or compare other episodes to see more.
          </p>
        </div>
      ) : (
        <ol className="relative ml-3 border-l border-border py-2" data-testid="events">
          {data.events.map((ev) => (
            <li key={`${ev.episodeId}-${ev.id}`} className="relative py-2 pl-4 pr-3">
              <span className="absolute -left-[5px] top-3.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-caution" aria-hidden />
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold tabular-nums">{ev.eventDate}</span>
                <Badge>{ev.region}</Badge>
                <Badge>{ev.category}</Badge>
                <span className="tabular-nums text-muted-foreground">
                  T{ev.offset >= 0 ? '+' : ''}
                  {ev.offset} of {ev.episodeId.split(':').pop()}
                </span>
              </div>
              <a className="mt-0.5 block text-sm text-primary hover:underline" href={ev.sourceUrl} target="_blank" rel="noreferrer">
                {ev.title}
              </a>
              <p className="text-xs text-muted-foreground">{ev.description}</p>
            </li>
          ))}
        </ol>
      )}
      <p className="border-t border-border px-3 py-1.5 text-[10.5px] text-muted-foreground">
        Mapped to the first session on/after the event date. Co-timing is association, not causation.
      </p>
    </Panel>
  )
}

/* ── Methodology ──────────────────────────────────────────────────── */

export function MethodologyPanel({ data }: { data: AnalysisResponse }) {
  return (
    <details className="group rounded-md border border-border bg-card">
      <summary className="flex cursor-pointer select-none items-center justify-between px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
        Methodology, data sources and limitations
        <span className="text-xs normal-case tracking-normal group-open:hidden">Show</span>
        <span className="hidden text-xs normal-case tracking-normal group-open:inline">Hide</span>
      </summary>
      <div className="space-y-2 border-t border-border p-3 text-xs leading-relaxed text-muted-foreground">
        <p>
          <span className="text-foreground">Source:</span>{' '}
          <a className="text-primary hover:underline" href={data.series.sourceUrl} target="_blank" rel="noreferrer">
            {data.series.sourceName}
          </a>{' '}
          ({data.series.sourceIdentifier}). {data.series.priceBasis}. {data.series.licenseNote}
        </p>
        <p>
          <span className="text-foreground">Coverage:</span> {data.coverage.observations.toLocaleString()} observations used;{' '}
          {data.coverage.droppedMissing} source rows without a value dropped; {data.coverage.rejectedInvalid} invalid rows rejected. Snapshot retrieved{' '}
          {new Date(data.coverage.retrievedAt).toUTCString()}.
        </p>
        <p>
          <span className="text-foreground">Episodes:</span> running peak of daily closes; confirmed at the first close ≤ 80% of the peak; the peak is T0; the
          episode ends at the first close ≥ the peak. Severity bands (custom): &lt;10% normal, 10–20% correction, 20–30% bear, 30–50% severe, 50–70% crisis, ≥70%
          extreme. <span className="text-foreground">Rallies:</span> a low→high move ≥ threshold, confirmed when price then falls ≥ threshold from the high.
        </p>
        <ul className="list-disc space-y-0.5 pl-4">
          {data.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
    </details>
  )
}

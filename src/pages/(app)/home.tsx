/**
 * BubbleWatch research dashboard. Public (signed-out capable); saved research
 * needs sign-in. All numbers come from the worker API — the client renders only.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { api, num, pct } from '../../lib/api'
import type { AnalysisParams, AnalysisResponse, EpisodesResponse, SeriesResponse } from '../../lib/api'
import { LINE_COLORS, NormalizedChart } from '../../components/research/NormalizedChart'
import { SavedResearch } from '../../components/research/SavedResearch'

type EpisodeItem = EpisodesResponse['episodes'][number]

function Card({ title, children, className = '' }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-border bg-card p-4 ${className}`}>
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
      {children}
    </section>
  )
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold">{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  )
}

const sel = 'rounded-md border border-input bg-background px-2 py-1.5 text-sm'

export default function Dashboard() {
  const [meta, setMeta] = useState<SeriesResponse | null>(null)
  const [params, setParams] = useState<AnalysisParams | null>(null)
  const [cutoffDraft, setCutoffDraft] = useState('')
  const [episodes, setEpisodes] = useState<EpisodesResponse | null>(null)
  const [result, setResult] = useState<AnalysisResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pendingRestore = useRef<AnalysisParams | null>(null)

  // 1. Series metadata and defaults.
  useEffect(() => {
    api
      .series()
      .then((m) => {
        setMeta(m)
        setParams({
          seriesId: m.series[0].id,
          targetEpisodeId: '',
          episodeIds: [],
          cutoff: null,
          ...m.controls.defaults,
        })
      })
      .catch((e: Error) => setError(e.message))
  }, [])

  // 2. Episodes for the selected series + cutoff; pick default target/comparisons.
  const seriesId = params?.seriesId
  const cutoff = params?.cutoff ?? null
  useEffect(() => {
    if (!seriesId) return
    let cancelled = false
    setLoading(true)
    api
      .episodes(seriesId, cutoff)
      .then((ep) => {
        if (cancelled) return
        setEpisodes(ep)
        const restore = pendingRestore.current
        pendingRestore.current = null
        if (restore) {
          setParams(restore)
          return
        }
        const list = ep.episodes
        const ids = new Set([...list.map((e) => e.id), ep.latestPullback?.id].filter(Boolean))
        setParams((p) => {
          if (!p) return p
          if (p.targetEpisodeId && ids.has(p.targetEpisodeId)) {
            return { ...p, episodeIds: p.episodeIds.filter((id) => ids.has(id)) }
          }
          // Latest situation first: the unconfirmed pullback if no episode is open, else the latest episode.
          const target = ep.latestPullback?.id ?? list.at(-1)?.id ?? ''
          const comps = (ep.latestPullback ? list.slice(-2) : list.slice(-3, -1)).map((e) => e.id)
          return { ...p, targetEpisodeId: target, episodeIds: comps }
        })
      })
      .catch((e: Error) => !cancelled && (setError(e.message), setLoading(false)))
    return () => {
      cancelled = true
    }
  }, [seriesId, cutoff])

  // 3. Analysis whenever parameters change.
  const runAnalysis = useCallback((p: AnalysisParams) => {
    setLoading(true)
    setError(null)
    api
      .analyze(p)
      .then((r) => setResult(r))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])
  useEffect(() => {
    if (params?.targetEpisodeId && episodes) runAnalysis(params)
  }, [params, episodes, runAnalysis])

  const update = (patch: Partial<AnalysisParams>) => setParams((p) => (p ? { ...p, ...patch } : p))

  function restore(config: AnalysisParams) {
    setCutoffDraft(config.cutoff ?? '')
    if (params && config.seriesId === params.seriesId && config.cutoff === params.cutoff) setParams(config)
    else {
      pendingRestore.current = config
      setParams(config)
    }
  }

  const allTargets: EpisodeItem[] = episodes
    ? [...episodes.episodes, ...(episodes.latestPullback ? [episodes.latestPullback] : [])]
    : []
  const maxComparisons = (meta?.controls.maxEpisodes ?? 8) - 1
  const target = result?.target
  const targetLine = result?.lines.find((l) => l.isTarget)
  const stale = !!error && !!result

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">BubbleWatch</h1>
          <p className="text-sm text-muted-foreground">
            Market-cycle research: detected drawdown episodes, normalized comparisons and price similarity. Not investment advice; no forecasts.
          </p>
        </div>
        {result && (
          <p className="text-xs text-muted-foreground" data-testid="freshness">
            Data {result.coverage.firstDate} → {result.coverage.lastDate}
            {result.coverage.cutoff ? ` (cutoff ${result.coverage.cutoff}; source to ${result.coverage.sourceLastDate})` : ''} · retrieved{' '}
            {new Date(result.coverage.retrievedAt).toUTCString()}
          </p>
        )}
      </header>

      {/* Controls */}
      <Card title="Controls">
        {!params ? (
          <p className="text-sm text-muted-foreground">{error ? '' : 'Loading series…'}</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
            <label className="flex flex-col gap-1 text-xs">
              Index
              <select className={sel} value={params.seriesId} onChange={(e) => update({ seriesId: e.target.value, targetEpisodeId: '', episodeIds: [] })}>
                {meta?.series.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </label>
            <form
              className="flex flex-col gap-1 text-xs"
              onSubmit={(e) => {
                e.preventDefault()
                update({ cutoff: cutoffDraft || null })
              }}
            >
              <label htmlFor="cutoff">Cutoff (inclusive; empty = latest)</label>
              <div className="flex gap-1">
                <input id="cutoff" type="date" className={`${sel} flex-1 min-w-0`} value={cutoffDraft} onChange={(e) => setCutoffDraft(e.target.value)} />
                <button type="submit" className="rounded-md border border-border px-2 text-xs">Apply</button>
              </div>
            </form>
            <label className="flex flex-col gap-1 text-xs lg:col-span-2">
              Target episode
              <select className={sel} value={params.targetEpisodeId} onChange={(e) => update({ targetEpisodeId: e.target.value, episodeIds: params.episodeIds.filter((id) => id !== e.target.value) })}>
                {allTargets.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.label} · {pct(e.peakToLowLoss)} to low
                  </option>
                ))}
              </select>
            </label>
            <div className="flex gap-2">
              <label className="flex flex-1 flex-col gap-1 text-xs">
                Pre-peak
                <select className={sel} value={params.preSessions} onChange={(e) => update({ preSessions: Number(e.target.value) })}>
                  {meta?.controls.windows.map((w) => <option key={w} value={w}>{w}</option>)}
                </select>
              </label>
              <label className="flex flex-1 flex-col gap-1 text-xs">
                Post-peak
                <select className={sel} value={params.postSessions} onChange={(e) => update({ postSessions: Number(e.target.value) })}>
                  {meta?.controls.windows.map((w) => <option key={w} value={w}>{w}</option>)}
                </select>
              </label>
            </div>
            <label className="flex flex-col gap-1 text-xs">
              Rally threshold
              <select className={sel} value={params.rallyThreshold} onChange={(e) => update({ rallyThreshold: Number(e.target.value) })}>
                {meta?.controls.rallyThresholds.map((t) => <option key={t} value={t}>{t * 100}%</option>)}
              </select>
            </label>
            <fieldset className="md:col-span-3 lg:col-span-6">
              <legend className="mb-1 text-xs">
                Compare with (max {maxComparisons}) — sessions windows count trading days
              </legend>
              <div className="flex flex-wrap gap-2">
                {episodes?.episodes
                  .filter((e) => e.id !== params.targetEpisodeId)
                  .map((e) => {
                    const checked = params.episodeIds.includes(e.id)
                    return (
                      <label key={e.id} className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs ${checked ? 'border-primary' : 'border-border'}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!checked && params.episodeIds.length >= maxComparisons}
                          onChange={() =>
                            update({ episodeIds: checked ? params.episodeIds.filter((x) => x !== e.id) : [...params.episodeIds, e.id] })
                          }
                        />
                        {e.peakDate} ({pct(e.peakToLowLoss, 0)})
                      </label>
                    )
                  })}
              </div>
            </fieldset>
          </div>
        )}
      </Card>

      {error && (
        <div role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
          {stale && ' — showing the last successful results below (stale).'}
        </div>
      )}
      {loading && <p className="text-xs text-muted-foreground" aria-live="polite">Computing…</p>}

      {result && target && targetLine && (
        <div className={stale ? 'opacity-60' : ''}>
          {/* KPIs */}
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6" data-testid="kpis">
            <Kpi
              label={target.status === 'open' ? 'Current drawdown from peak' : 'Status'}
              value={target.status === 'open' ? pct(target.currentLoss) : 'Recovered'}
              sub={target.status === 'open' ? `as of ${target.endDate} · ${target.currentSeverity}` : `on ${target.recoveryDate}`}
            />
            <Kpi label="Peak-to-observed-low loss" value={pct(target.peakToLowLoss)} sub={`max severity: ${target.maxSeverity} · low ${target.lowDate}`} />
            <Kpi label="Peak" value={num(target.peakClose, 2)} sub={target.peakDate} />
            <Kpi
              label="Sessions peak → low / end"
              value={`${target.sessionsToLow} / ${target.sessionsObserved}`}
              sub={`${target.calendarDaysToLow} calendar days to low`}
            />
            <Kpi
              label="Recovery duration"
              value={target.sessionsToRecovery === null ? 'N/A' : `${target.sessionsToRecovery} sessions`}
              sub={target.sessionsLowToRecovery === null ? 'not recovered (as of data)' : `${target.sessionsLowToRecovery} from low`}
            />
            <Kpi
              label={`Confirmed rallies ≥${result.request.rallyThreshold * 100}%`}
              value={String(targetLine.rallySummary.confirmedCount)}
              sub={`avg ${pct(targetLine.rallySummary.averageAmplitude)} · max ${pct(targetLine.rallySummary.maxAmplitude)} · vol ${pct(target.volatility)}`}
            />
          </div>
          {target.kind === 'pullback' && (
            <p className="mb-3 text-xs text-muted-foreground">
              The target is the latest running peak with no confirmed 20% decline — shown as an unconfirmed pullback, not a bear market.
            </p>
          )}
          {target.leftEdgeIncomplete && (
            <p className="mb-3 text-xs text-muted-foreground">Peak is the first available observation; the decline may have started earlier (incomplete left edge).</p>
          )}

          <Card title={`Normalized paths (100 = peak close) — ${result.series.label}`}>
            <NormalizedChart data={result} />
          </Card>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card title="Episode metrics">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-left text-muted-foreground">
                    <tr>
                      <th className="py-1 pr-2">Episode</th><th className="pr-2">Confirmed</th><th className="pr-2">Low</th><th className="pr-2">Loss</th>
                      <th className="pr-2">Recovery</th><th className="pr-2">MDD</th><th className="pr-2">Rallies</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.lines.map((l, i) => (
                      <tr key={l.episodeId} className="border-t border-border">
                        <td className="py-1 pr-2">
                          <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: LINE_COLORS[i % LINE_COLORS.length] }} />
                          {l.episode.peakDate}{l.isTarget ? ' (target)' : ''}
                        </td>
                        <td className="pr-2">{l.episode.confirmDate ?? 'N/A'}</td>
                        <td className="pr-2">{l.episode.lowDate} (+{l.episode.sessionsToLow})</td>
                        <td className="pr-2">{pct(l.episode.peakToLowLoss)} <span className="text-muted-foreground">{l.episode.maxSeverity}</span></td>
                        <td className="pr-2">{l.episode.recoveryDate ? `${l.episode.recoveryDate} (+${l.episode.sessionsToRecovery})` : 'open'}</td>
                        <td className="pr-2">{pct(l.episode.maxDrawdown)}</td>
                        <td className="pr-2">{l.rallySummary.confirmedCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card title={`Price similarity to target (horizon-matched)`}>
              <p className="mb-2 text-xs text-muted-foreground">
                Score = 100 × max(0, 1 − D), D = {result.similarity.weights.path}·path + {result.similarity.weights.loss}·loss + {result.similarity.weights.last}·last-return distance,
                compared on sessions 0..H only (H ≥ {result.similarity.minHorizon}). A heuristic, not a probability.
              </p>
              <div className="max-h-72 overflow-auto">
                <table className="w-full text-xs" data-testid="similarity">
                  <thead className="text-left text-muted-foreground">
                    <tr><th className="py-1 pr-2">Candidate</th><th className="pr-2">Score</th><th className="pr-2">H</th><th className="pr-2">path</th><th className="pr-2">loss</th><th className="pr-2">last</th></tr>
                  </thead>
                  <tbody>
                    {result.similarity.results.map((s) => (
                      <tr key={s.candidateId} className="border-t border-border">
                        <td className="py-1 pr-2">{s.label}</td>
                        {s.eligible ? (
                          <>
                            <td className="pr-2 font-semibold">{s.score!.toFixed(1)}</td>
                            <td className="pr-2">{s.horizon}</td>
                            <td className="pr-2">{s.d1!.toFixed(3)}</td>
                            <td className="pr-2">{s.d2!.toFixed(3)}</td>
                            <td className="pr-2">{s.d3!.toFixed(3)}</td>
                          </>
                        ) : (
                          <td className="pr-2 text-muted-foreground" colSpan={5}>N/A — {s.reason}</td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card title={`Rallies in target (threshold ${result.request.rallyThreshold * 100}%)`}>
              {targetLine.rallies.length === 0 ? (
                <p className="text-sm text-muted-foreground">No rallies at this threshold.</p>
              ) : (
                <div className="max-h-72 overflow-auto">
                  <table className="w-full text-xs" data-testid="rallies">
                    <thead className="text-left text-muted-foreground">
                      <tr><th className="py-1 pr-2">Low</th><th className="pr-2">High</th><th className="pr-2">Size</th><th className="pr-2">Sessions</th><th className="pr-2">From peak</th><th className="pr-2">Status</th></tr>
                    </thead>
                    <tbody>
                      {targetLine.rallies.map((r) => (
                        <tr key={r.lowDate} className="border-t border-border">
                          <td className="py-1 pr-2">{r.lowDate} ({num(r.lowClose, 0)})</td>
                          <td className="pr-2">{r.highDate} ({num(r.highClose, 0)})</td>
                          <td className="pr-2">{pct(r.amplitude)}</td>
                          <td className="pr-2">{r.durationSessions}</td>
                          <td className="pr-2">+{r.sessionsFromPeakToLow}</td>
                          <td className="pr-2">{r.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card title="Macro events in displayed windows">
              {result.events.length === 0 ? (
                <p className="text-sm text-muted-foreground">No curated events fall inside the selected windows.</p>
              ) : (
                <ul className="max-h-72 space-y-2 overflow-auto text-xs" data-testid="events">
                  {result.events.map((ev) => (
                    <li key={`${ev.episodeId}-${ev.id}`}>
                      <div>
                        <span className="font-medium">{ev.eventDate}</span> · {ev.region} · {ev.category} ·{' '}
                        <a className="underline" href={ev.sourceUrl} target="_blank" rel="noreferrer">{ev.title}</a>
                      </div>
                      <div className="text-muted-foreground">
                        Session {ev.offset > 0 ? `+${ev.offset}` : ev.offset} of episode peaking {ev.episodeId.split(':').pop()} (first session on/after {ev.sessionDate}). {ev.description}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-muted-foreground">Events are context; co-timing with price moves is not evidence of causation.</p>
            </Card>
          </div>
        </div>
      )}

      <Card title="Saved research (private)">
        <SavedResearch current={params?.targetEpisodeId ? params : null} onLoad={restore} />
      </Card>

      {result && (
        <Card title="Method, sources and limitations">
          <div className="space-y-2 text-xs text-muted-foreground">
            <p>
              Source: <a className="underline" href={result.series.sourceUrl} target="_blank" rel="noreferrer">{result.series.sourceName}</a> ({result.series.sourceIdentifier}).{' '}
              {result.series.priceBasis}. {result.series.licenseNote}
            </p>
            <p>
              Coverage: {result.coverage.observations.toLocaleString()} observations used; {result.coverage.droppedMissing} source rows with no value dropped;{' '}
              {result.coverage.rejectedInvalid} invalid rows rejected.
            </p>
            <p>
              Episode rule: running peak of daily closes; an episode is confirmed at the first close ≤ 80% of the peak, the peak becomes day 0, and the episode ends at the first close ≥ the peak.
              Severity bands (custom): &lt;10% normal, 10–20% correction, 20–30% bear, 30–50% severe, 50–70% crisis, ≥70% extreme.
              Rallies: a low-to-high move ≥ threshold, confirmed when price then falls ≥ threshold from the high.
            </p>
            <ul className="list-disc pl-4">
              {result.limitations.map((l) => <li key={l}>{l}</li>)}
            </ul>
          </div>
        </Card>
      )}
    </div>
  )
}

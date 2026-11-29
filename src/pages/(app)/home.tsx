/**
 * BubbleWatch research dashboard. Public (signed-out capable); saved research
 * needs sign-in. All numbers come from the worker API — the client renders only.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Bookmark, SlidersHorizontal } from 'lucide-react'
import { api, num } from '../../lib/api'
import type { AnalysisParams, AnalysisResponse, EpisodesResponse, SeriesResponse } from '../../lib/api'
import { NormalizedChart } from '../../components/research/NormalizedChart'
import { SavedResearch } from '../../components/research/SavedResearch'
import { AiResearchPanel } from '../../components/research/AiResearchPanel'
import { CompareChips, ComparePicker } from '../../components/research/ComparePicker'
import { DrawdownProfilePanel, EpisodeMetricsPanel, EventsPanel, MethodologyPanel, RallyPanel, severityTone, SimilarityPanel } from '../../components/research/panels'
import { Badge, buttonCls, gainPct, lossPct, Panel, primaryButtonCls, selectCls, Stat } from '../../components/research/ui'

type EpisodeItem = EpisodesResponse['episodes'][number]

export default function Dashboard() {
  const [showAdvanced, setShowAdvanced] = useState(false)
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

  const maxComparisons = (meta?.controls.maxEpisodes ?? 8) - 1
  const target = result?.target
  const targetLine = result?.lines.find((l) => l.isTarget)
  const stale = !!error && !!result

  const toggleCompare = (id: string) =>
    params &&
    update({
      episodeIds: params.episodeIds.includes(id)
        ? params.episodeIds.filter((x) => x !== id)
        : params.episodeIds.length < maxComparisons
          ? [...params.episodeIds, id]
          : params.episodeIds,
    })

  function focusSave() {
    const panel = document.getElementById('saved-research')
    panel?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const input = document.getElementById('save-name') as HTMLInputElement | null
    if (input) setTimeout(() => input.focus(), 300)
    else (panel?.querySelector('button') as HTMLButtonElement | null)?.focus()
  }

  const seriesLabel = meta?.series.find((s) => s.id === params?.seriesId)?.label ?? 'Loading…'
  const openEpisode = episodes?.episodes.find((e) => e.status === 'open') ?? null
  const marketState = openEpisode ?? episodes?.latestPullback ?? null
  const confirmedTargets = episodes ? [...episodes.episodes].reverse() : []
  // Pin the data date so a saved study rebuilds exactly as saved, even after a data refresh
  // removes or renames its "latest pullback" target.
  const saveConfig: AnalysisParams | null =
    params?.targetEpisodeId && episodes ? { ...params, cutoff: params.cutoff ?? episodes.coverage.lastDate } : null
  const largestRally = targetLine?.rallySummary.maxAmplitude ?? null

  return (
    <div className="mx-auto max-w-[1600px] space-y-3 px-3 pb-10 pt-3 sm:px-4">
      {/* Page header */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold text-foreground sm:text-2xl">{seriesLabel}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground" data-testid="freshness">
            {marketState && (
              <span className="flex items-center gap-1.5">
                {marketState.kind === 'confirmed' ? (
                  <Badge tone="negative">{marketState.currentSeverity ?? marketState.maxSeverity} · unrecovered</Badge>
                ) : (
                  <Badge tone={marketState.currentLoss && marketState.currentLoss >= 0.1 ? 'negative' : 'neutral'}>
                    {marketState.currentSeverity ?? 'normal'} · no bear confirmed
                  </Badge>
                )}
                <span className="tabular-nums">
                  <span className="text-negative">{lossPct(marketState.currentLoss)}</span> from {marketState.peakDate} peak
                </span>
              </span>
            )}
            {episodes && (
              <span className="tabular-nums">
                Data {episodes.coverage.firstDate} → {episodes.coverage.lastDate}
                {episodes.coverage.cutoff ? (
                  <span className="text-caution"> · cutoff {episodes.coverage.cutoff} (source to {episodes.coverage.sourceLastDate})</span>
                ) : (
                  ' · latest available'
                )}
              </span>
            )}
          </div>
        </div>
        <button type="button" className={primaryButtonCls} onClick={focusSave}>
          <Bookmark className="h-3.5 w-3.5" aria-hidden /> Save research
        </button>
      </header>

      {/* Toolbar */}
      <div className="rounded-md border border-border bg-card p-2">
        {!params ? (
          <div className="h-8 animate-pulse rounded bg-secondary" aria-label="Loading controls" />
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-[11rem] flex-col gap-0.5 text-[10.5px] uppercase tracking-wide text-muted-foreground">
              Index
              <select className={selectCls} value={params.seriesId} onChange={(e) => update({ seriesId: e.target.value, targetEpisodeId: '', episodeIds: [] })}>
                {meta?.series.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </label>
            <label className="flex min-w-[15rem] flex-[2] flex-col gap-0.5 text-[10.5px] uppercase tracking-wide text-muted-foreground">
              Target episode
              <select
                className={selectCls}
                value={params.targetEpisodeId}
                onChange={(e) => update({ targetEpisodeId: e.target.value, episodeIds: params.episodeIds.filter((id) => id !== e.target.value) })}
              >
                {episodes?.latestPullback && (
                  <optgroup label="Current (no confirmed bear)">
                    <option value={episodes.latestPullback.id}>
                      {episodes.latestPullback.label} · {lossPct(episodes.latestPullback.peakToLowLoss)}
                    </option>
                  </optgroup>
                )}
                <optgroup label="Confirmed episodes (newest first)">
                  {confirmedTargets.map((e: EpisodeItem) => (
                    <option key={e.id} value={e.id}>
                      {e.label} · {lossPct(e.peakToLowLoss)} to low
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            <div className="flex min-w-[11rem] flex-1 flex-col gap-0.5 text-[10.5px] uppercase tracking-wide text-muted-foreground">
              <span>Compare with · max {maxComparisons}</span>
              <ComparePicker
                episodes={episodes?.episodes ?? []}
                targetId={params.targetEpisodeId}
                selected={params.episodeIds}
                max={maxComparisons}
                onChange={(ids) => update({ episodeIds: ids })}
              />
            </div>
            <form
              className="flex flex-col gap-0.5 text-[10.5px] uppercase tracking-wide text-muted-foreground"
              onSubmit={(e) => {
                e.preventDefault()
                update({ cutoff: cutoffDraft || null })
              }}
            >
              <label htmlFor="cutoff">Cutoff (inclusive)</label>
              <div className="flex gap-1">
                <input id="cutoff" type="date" className={`${selectCls} w-[9.5rem]`} value={cutoffDraft} onChange={(e) => setCutoffDraft(e.target.value)} />
                <button type="submit" className={buttonCls}>Apply</button>
                {params.cutoff && (
                  <button
                    type="button"
                    className={buttonCls}
                    onClick={() => {
                      setCutoffDraft('')
                      update({ cutoff: null })
                    }}
                  >
                    Latest
                  </button>
                )}
              </div>
            </form>
            <button
              type="button"
              className={`${buttonCls} ml-auto`}
              aria-expanded={showAdvanced}
              aria-controls="advanced-settings"
              onClick={() => setShowAdvanced((v) => !v)}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden /> Advanced
              <span className="tabular-nums text-muted-foreground">
                {params.preSessions}/{params.postSessions} · {params.rallyThreshold * 100}%
              </span>
            </button>
          </div>
        )}
        {params && params.episodeIds.length > 0 && (
          <div className="mt-2">
            <CompareChips selected={params.episodeIds} onRemove={(id) => update({ episodeIds: params.episodeIds.filter((x) => x !== id) })} />
          </div>
        )}
        {params && showAdvanced && (
          <div id="advanced-settings" className="mt-2 flex flex-wrap items-end gap-3 border-t border-border pt-2">
            <label className="flex flex-col gap-0.5 text-[10.5px] uppercase tracking-wide text-muted-foreground">
              Pre-peak window (sessions)
              <select className={selectCls} value={params.preSessions} onChange={(e) => update({ preSessions: Number(e.target.value) })}>
                {meta?.controls.windows.map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-0.5 text-[10.5px] uppercase tracking-wide text-muted-foreground">
              Post-peak window (sessions)
              <select className={selectCls} value={params.postSessions} onChange={(e) => update({ postSessions: Number(e.target.value) })}>
                {meta?.controls.windows.map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-0.5 text-[10.5px] uppercase tracking-wide text-muted-foreground">
              Rally threshold
              <select className={selectCls} value={params.rallyThreshold} onChange={(e) => update({ rallyThreshold: Number(e.target.value) })}>
                {meta?.controls.rallyThresholds.map((t) => <option key={t} value={t}>{t * 100}%</option>)}
              </select>
            </label>
            <p className="max-w-md text-[11px] text-muted-foreground">
              Windows count trading sessions before/after the peak (T0). The similarity horizon also caps at the post-peak window.
            </p>
          </div>
        )}
      </div>

      {/* Status */}
      <div aria-live="polite" className="min-h-[2px]">
        {loading && <div className="h-0.5 w-full overflow-hidden rounded bg-secondary"><div className="h-full w-1/3 animate-pulse bg-primary" /></div>}
      </div>
      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-md border border-negative/40 bg-negative/10 px-3 py-2 text-sm text-negative">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div>
            <div>{error}</div>
            {stale && <div className="text-xs opacity-80">Showing the last successful results below — they do not reflect the current controls.</div>}
          </div>
          {params && (
            <button type="button" className={`${buttonCls} ml-auto`} onClick={() => runAnalysis(params)}>
              Retry
            </button>
          )}
        </div>
      )}

      {!result && !error && (
        <div className="space-y-3" aria-label="Loading analysis">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
            {Array.from({ length: 5 }, (_, i) => <div key={i} className="h-[76px] animate-pulse rounded-md border border-border bg-card" />)}
          </div>
          <div className="h-[420px] animate-pulse rounded-md border border-border bg-card" />
        </div>
      )}

      {result && target && targetLine && (
        <div className={`space-y-3 ${stale ? 'opacity-60' : ''}`}>
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5" data-testid="kpis">
            <Stat
              label={target.status === 'open' ? 'Current drawdown' : 'Drawdown'}
              value={target.status === 'open' ? lossPct(target.currentLoss) : 'Recovered'}
              tone={target.status === 'open' ? 'negative' : 'positive'}
              sub={
                target.status === 'open' ? (
                  <span className="flex items-center gap-1.5">
                    <Badge tone={severityTone(target.currentSeverity ?? 'normal')}>{target.currentSeverity}</Badge> as of {target.endDate}
                  </span>
                ) : (
                  `on ${target.recoveryDate}`
                )
              }
            />
            <Stat
              label="Max loss"
              value={lossPct(target.peakToLowLoss)}
              tone="negative"
              sub={
                <span className="flex items-center gap-1.5">
                  <Badge tone={severityTone(target.maxSeverity)}>{target.maxSeverity}</Badge> low {target.lowDate}
                </span>
              }
            />
            <Stat
              label="Sessions since peak"
              value={target.sessionsObserved.toLocaleString()}
              sub={`low at T+${target.sessionsToLow} · ${target.calendarDaysToLow} cal. days`}
            />
            <Stat
              label="Recovery"
              value={target.sessionsToRecovery === null ? 'Unrecovered' : `${target.sessionsToRecovery.toLocaleString()} sess.`}
              tone={target.sessionsToRecovery === null ? 'neutral' : 'positive'}
              sub={
                target.sessionsToRecovery === null ? (
                  <span className="flex items-center gap-1.5">
                    <Badge tone={target.kind === 'pullback' ? 'neutral' : 'negative'}>{target.kind === 'pullback' ? 'pullback' : 'open'}</Badge> peak {num(target.peakClose, 2)}
                  </span>
                ) : (
                  `${target.sessionsLowToRecovery} from low · ${target.recoveryDate}`
                )
              }
            />
            <Stat
              label="Largest rally"
              value={gainPct(largestRally)}
              tone={largestRally === null ? 'neutral' : 'positive'}
              sub={`${targetLine.rallySummary.confirmedCount} confirmed ≥${result.request.rallyThreshold * 100}%`}
            />
          </div>
          {(target.kind === 'pullback' || target.leftEdgeIncomplete) && (
            <p className="text-xs text-muted-foreground">
              {target.kind === 'pullback' && 'Target is the latest running peak without a confirmed 20% decline — an unconfirmed pullback, not a bear market. '}
              {target.leftEdgeIncomplete && 'The peak is the first available observation; the decline may have started earlier.'}
            </p>
          )}

          {/* Chart 70% + similarity 30% */}
          <div className="grid gap-3 xl:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]">
            <Panel
              title="Normalized paths · 100 = peak close"
              actions={<span className="tabular-nums text-muted-foreground">T−{result.request.preSessions} … T+{result.request.postSessions}</span>}
              className="min-w-0"
            >
              <NormalizedChart data={result} />
            </Panel>
            <SimilarityPanel
              data={result}
              comparing={params?.episodeIds ?? []}
              canAdd={(params?.episodeIds.length ?? 0) < maxComparisons}
              onToggle={toggleCompare}
            />
          </div>

          {/* Metrics + rallies */}
          <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <EpisodeMetricsPanel data={result} />
            <RallyPanel data={result} />
          </div>

          <DrawdownProfilePanel data={result} />

          {/* AI research (paid, user-billed, click-to-run) */}
          <AiResearchPanel params={params?.targetEpisodeId ? params : null} />

          {/* Events + saved research */}
          <div className="grid items-start gap-3 lg:grid-cols-2">
            <EventsPanel data={result} />
            <Panel title="Saved research · private" id="saved-research">
              <SavedResearch current={saveConfig} onLoad={restore} />
            </Panel>
          </div>

          <MethodologyPanel data={result} />
        </div>
      )}

      {!result && error && (
        <Panel title="Saved research · private" id="saved-research">
          <SavedResearch current={saveConfig} onLoad={restore} />
        </Panel>
      )}
    </div>
  )
}

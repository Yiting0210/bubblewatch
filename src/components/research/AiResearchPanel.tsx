/**
 * AI research report (server action `aiResearchReport`). Paid calls run only
 * when a signed-in user clicks Generate; each one uses that user's own
 * DeepSpace credits. The dashboard works without this panel.
 */

import { useState } from 'react'
import { AuthOverlay, getAuthToken, useAuth } from 'deepspace'
import { Sparkles } from 'lucide-react'
import type { AnalysisParams } from '../../lib/api'
import { Badge, buttonCls, Panel, primaryButtonCls } from './ui'

interface Evidence {
  n: number
  title: string
  url: string
  publishedDate: string
  snippet: string
}
interface Point {
  point: string
  sources: number[]
}
interface ReportData {
  report: {
    headline: string
    summary: string
    historicalComparison: string[]
    supportingEvidence: Point[]
    contraryEvidence: Point[]
    unknowns: string[]
    droppedCitations: number
    uncitedObservations?: string[]
    unverifiedNumbers?: string[]
  }
  evidence: Evidence[]
  evidenceWindow: { start: string; end: string }
  evidenceNote: string | null
  btc: { status: 'current' | 'skipped' | 'unavailable'; usd: number | null; fetchedAt: string | null; note: string }
  model: string
  generatedAt: string
  settings: AnalysisParams
  dataThrough: string
  cached: boolean
}
type State =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string; code?: string }
  | { kind: 'done'; data: ReportData }

async function runReport(params: AnalysisParams): Promise<{ success: boolean; data?: ReportData; error?: string; code?: string }> {
  const token = await getAuthToken()
  if (!token) return { success: false, error: 'Sign in to generate a report.', code: 'unauthorized' }
  try {
    const res = await fetch('/api/actions/aiResearchReport', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(params),
    })
    if (res.status === 401) return { success: false, error: 'Your session expired. Sign in again.', code: 'unauthorized' }
    const body = (await res.json()) as { success?: boolean; data?: ReportData; error?: string; code?: string }
    return { success: !!body.success, data: body.data, error: body.error ?? `Request failed (HTTP ${res.status})`, code: body.code }
  } catch {
    return { success: false, error: 'Network error. Check your connection and try again.', code: 'network' }
  }
}

function Cites({ sources, evidence }: { sources: number[]; evidence: Evidence[] }) {
  if (sources.length === 0) return <span className="ml-1 text-[10.5px] text-muted-foreground">(no source)</span>
  return (
    <span className="ml-1">
      {sources.map((n) => {
        const ev = evidence.find((e) => e.n === n)
        return ev ? (
          <a key={n} href={`#ev-${n}`} className="ml-0.5 text-[11px] text-primary hover:underline" title={`${ev.title}${ev.snippet ? ` — "${ev.snippet}"` : ''}`}>
            [{n}]
          </a>
        ) : null
      })}
    </span>
  )
}

export function AiResearchPanel({ params }: { params: AnalysisParams | null }) {
  const { isSignedIn } = useAuth()
  const [state, setState] = useState<State>({ kind: 'idle' })
  const [showAuth, setShowAuth] = useState(false)
  const settingsKey = params ? JSON.stringify(params) : ''
  const stale = state.kind === 'done' && JSON.stringify(state.data.settings) !== settingsKey

  async function generate() {
    if (!params) return
    setState({ kind: 'loading' })
    const r = await runReport(params)
    setState(r.success && r.data ? { kind: 'done', data: r.data } : { kind: 'error', message: r.error ?? 'Report failed.', code: r.code })
  }

  return (
    <Panel
      title="AI research report · beta"
      actions={<span className="text-muted-foreground">Coinbase · Exa · Anthropic via DeepSpace</span>}
    >
      <div className="space-y-3 text-sm">
        <p className="text-xs text-muted-foreground">
          Summarizes the computed metrics above with dated web evidence (Exa, published on or before the analysis end date) and, only without a historical
          cutoff, the current Bitcoin price (Coinbase). <span className="text-caution">Each report uses your own DeepSpace credits</span> (a few cents at most);
          max 5 per day. Attempts that fail before any paid call succeeds (for example, not enough credits) do not count; reports served from cache
          are free. Nothing runs until you click Generate.
        </p>

        {!isSignedIn ? (
          <div>
            <button type="button" className={buttonCls} onClick={() => setShowAuth(true)}>
              Sign in to generate a report
            </button>
            {showAuth && <AuthOverlay onClose={() => setShowAuth(false)} />}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={primaryButtonCls} disabled={!params || state.kind === 'loading'} onClick={generate}>
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
              {state.kind === 'loading' ? 'Generating… (about 10–30 s)' : state.kind === 'done' ? 'Regenerate for current settings' : 'Generate report (uses your credits)'}
            </button>
            {stale && <span className="text-xs text-caution">Settings changed since this report was generated.</span>}
          </div>
        )}

        <div aria-live="polite">
          {state.kind === 'loading' && <div className="h-0.5 w-full overflow-hidden rounded bg-secondary"><div className="h-full w-1/3 animate-pulse bg-primary" /></div>}
          {state.kind === 'error' && (
            <div role="alert" className="rounded border border-negative/40 bg-negative/10 px-3 py-2 text-xs text-negative">
              <div>{state.message}</div>
              {state.code === 'insufficient_credits' && (
                <a className="mt-1 inline-block text-primary underline" href="https://dashboard.deep.space" target="_blank" rel="noreferrer">
                  Open DeepSpace dashboard to add credits
                </a>
              )}
              {state.code !== 'daily_limit' && state.code !== 'billing_misconfigured' && state.code !== 'insufficient_credits' && (
                <button type="button" className={`${buttonCls} mt-2`} onClick={generate}>
                  Retry
                </button>
              )}
            </div>
          )}
        </div>

        {state.kind === 'done' && (
          <article className={`space-y-3 ${stale ? 'opacity-60' : ''}`} data-testid="ai-report">
            <header>
              <h3 className="text-base font-semibold text-foreground">{state.data.report.headline}</h3>
              <p className="mt-1 text-sm text-foreground/90">{state.data.report.summary}</p>
            </header>

            {state.data.report.historicalComparison.length > 0 && (
              <section>
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Historical comparison (from computed metrics)</h4>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
                  {state.data.report.historicalComparison.map((t) => <li key={t}>{t}</li>)}
                </ul>
              </section>
            )}

            <div className="grid gap-3 md:grid-cols-2">
              {(['supportingEvidence', 'contraryEvidence'] as const).map((k) => (
                <section key={k}>
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {k === 'supportingEvidence' ? 'Model-cited: supporting' : 'Model-cited: contrary'}
                    <span className="ml-1 normal-case tracking-normal">(the model's reading — check the cited source)</span>
                  </h4>
                  {state.data.report[k].length === 0 ? (
                    <p className="mt-1 text-xs text-muted-foreground">None identified.</p>
                  ) : (
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
                      {state.data.report[k].map((p) => (
                        <li key={p.point}>
                          {p.point}
                          <Cites sources={p.sources} evidence={state.data.evidence} />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>

            {(state.data.report.uncitedObservations?.length ?? 0) > 0 && (
              <section>
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Uncited model observations (no source)</h4>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
                  {state.data.report.uncitedObservations!.map((t) => <li key={t}>{t}</li>)}
                </ul>
              </section>
            )}

            {(state.data.report.unverifiedNumbers?.length ?? 0) > 0 && (
              <p role="note" className="rounded border border-caution/40 bg-caution/10 px-3 py-2 text-xs text-caution">
                Numbers not found in the computed metrics or the retrieved sources: {state.data.report.unverifiedNumbers!.join(', ')}. Treat them as unverified.
              </p>
            )}

            {state.data.report.unknowns.length > 0 && (
              <section>
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Unknowns</h4>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
                  {state.data.report.unknowns.map((t) => <li key={t}>{t}</li>)}
                </ul>
              </section>
            )}

            <section className="rounded border border-border bg-background/40 px-3 py-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold">Bitcoin (Coinbase)</span>
                <Badge tone={state.data.btc.status === 'current' ? 'accent' : 'neutral'}>{state.data.btc.status}</Badge>
                {state.data.btc.usd !== null && (
                  <span className="tabular-nums">
                    ${state.data.btc.usd.toLocaleString('en-US', { maximumFractionDigits: 2 })} at {new Date(state.data.btc.fetchedAt!).toUTCString()}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-muted-foreground">{state.data.btc.note}</p>
            </section>

            <section>
              <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Sources (Exa, published {state.data.evidenceWindow.start} → {state.data.evidenceWindow.end})
              </h4>
              {state.data.evidenceNote && <p className="mt-1 text-xs text-negative">{state.data.evidenceNote}</p>}
              {state.data.evidence.length === 0 ? (
                <p className="mt-1 text-xs text-muted-foreground">No dated sources were found inside the window; the report relies on computed metrics only.</p>
              ) : (
                <ol className="mt-1 space-y-1 text-xs">
                  {state.data.evidence.map((e) => (
                    <li key={e.n} id={`ev-${e.n}`}>
                      <span className="tabular-nums text-muted-foreground">[{e.n}] {e.publishedDate}</span>{' '}
                      <a className="text-primary hover:underline" href={e.url} target="_blank" rel="noreferrer">
                        {e.title}
                      </a>{' '}
                      <span className="text-muted-foreground">— {new URL(e.url).hostname}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <p className="text-[10.5px] text-muted-foreground">
              Generated {new Date(state.data.generatedAt).toUTCString()} by {state.data.model} from data through {state.data.dataThrough}
              {state.data.settings.cutoff ? ` (cutoff ${state.data.settings.cutoff})` : ''}
              {state.data.cached ? ' · served from cache: generated earlier for the same settings and data date, no new charge; the Bitcoin price is from that time' : ''}
              {state.data.report.droppedCitations > 0 ? ` · ${state.data.report.droppedCitations} invalid citation(s) removed` : ''}. AI text can be
              wrong; it is not investment advice. Sources are external and unverified, unlike the curated event list.
            </p>
          </article>
        )}
      </div>
    </Panel>
  )
}

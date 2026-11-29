/**
 * Dependency-free SVG chart of normalized episode paths (100 = peak close),
 * x = trading sessions from peak. Missing sessions are gaps; nothing is
 * interpolated or extrapolated. All values come from the API response.
 *
 * Interaction: hover, or focus the chart and use ←/→ (Shift = 10 sessions),
 * Home/End, Esc.
 */

import { useMemo, useRef, useState } from 'react'
import type { AnalysisResponse } from '../../lib/api'
import { num } from '../../lib/api'

const TARGET_COLOR = '#6BA7FF'
const HISTORY_COLORS = ['#C9A66B', '#9C8AD0', '#5FAFB0', '#C98A6B', '#B97FA8', '#8FA96B', '#7F8EA3']
const GRID = '#243247'
const AXIS_TEXT = '#92A1B5'
const THRESHOLD = '#F17B86'

/** Color for line i of the response (the server always puts the target first). */
export function lineColor(i: number, isTarget: boolean): string {
  return isTarget ? TARGET_COLOR : HISTORY_COLORS[(Math.max(1, i) - 1) % HISTORY_COLORS.length]
}

const W = 1000
const H = 420
const M = { l: 44, r: 14, t: 14, b: 30 }

function niceStep(span: number, target: number): number {
  const raw = span / target
  const mag = 10 ** Math.floor(Math.log10(raw))
  const n = raw / mag
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag
}

export function NormalizedChart({ data }: { data: AnalysisResponse }) {
  const [hover, setHover] = useState<number | null>(null)
  const [cursorX, setCursorX] = useState(0)
  const wrapRef = useRef<HTMLDivElement>(null)
  const { preSessions, postSessions } = data.request
  const xMin = -preSessions
  const xMax = postSessions

  const { yMin, yMax } = useMemo(() => {
    let lo = Infinity
    let hi = -Infinity
    for (const l of data.lines)
      for (const p of l.points) {
        if (p.normalized < lo) lo = p.normalized
        if (p.normalized > hi) hi = p.normalized
      }
    if (!Number.isFinite(lo)) return { yMin: 0, yMax: 120 }
    lo = Math.min(lo, 78)
    hi = Math.max(hi, 102)
    const pad = (hi - lo) * 0.04
    return { yMin: Math.max(0, lo - pad), yMax: hi + pad }
  }, [data])

  const sx = (x: number) => M.l + ((x - xMin) / Math.max(1, xMax - xMin)) * (W - M.l - M.r)
  const sy = (y: number) => M.t + (1 - (y - yMin) / (yMax - yMin)) * (H - M.t - M.b)

  const paths = useMemo(
    () =>
      data.lines.map((line) => {
        let d = ''
        let prev: number | null = null
        for (const p of line.points) {
          d += `${prev !== null && p.offset === prev + 1 ? 'L' : 'M'}${sx(p.offset).toFixed(1)},${sy(p.normalized).toFixed(1)}`
          prev = p.offset
        }
        return d
      }),
    [data, yMin, yMax],
  )

  const yTicks = useMemo(() => {
    const step = niceStep(yMax - yMin, 6)
    const out: number[] = []
    for (let v = Math.ceil(yMin / step) * step; v <= yMax; v += step) out.push(Math.round(v * 100) / 100)
    return out
  }, [yMin, yMax])
  const xTicks = useMemo(() => {
    const step = niceStep(Math.max(1, xMax - xMin), 8)
    const out: number[] = []
    for (let v = Math.ceil(xMin / step) * step; v <= xMax; v += step) out.push(v)
    if (!out.includes(0)) out.push(0)
    return out.sort((a, b) => a - b)
  }, [xMin, xMax])

  const targetEvents = data.events.filter((e) => e.episodeId === data.target.id)
  const targetLine = data.lines.find((l) => l.isTarget)
  // Rally bands for the target: low→high span, clipped to the visible window.
  const rallyBands = (targetLine?.rallies ?? [])
    .map((r) => ({ r, a: r.lowIndex - targetLine!.episode.peakIndex, b: r.highIndex - targetLine!.episode.peakIndex }))
    .filter(({ a, b }) => b >= xMin && a <= xMax)

  function onMove(evt: React.MouseEvent<SVGSVGElement>) {
    const rect = evt.currentTarget.getBoundingClientRect()
    const x = ((evt.clientX - rect.left) / rect.width) * W
    const off = Math.round(xMin + ((x - M.l) / (W - M.l - M.r)) * (xMax - xMin))
    setCursorX(evt.clientX - rect.left)
    setHover(off < xMin || off > xMax ? null : off)
  }

  function onKey(evt: React.KeyboardEvent<SVGSVGElement>) {
    const step = evt.shiftKey ? 10 : 1
    let next: number | null = hover ?? 0
    if (evt.key === 'ArrowRight') next = Math.min(xMax, next + step)
    else if (evt.key === 'ArrowLeft') next = Math.max(xMin, next - step)
    else if (evt.key === 'Home') next = xMin
    else if (evt.key === 'End') next = xMax
    else if (evt.key === 'Escape') next = null
    else return
    evt.preventDefault()
    setHover(next)
    const width = wrapRef.current?.clientWidth ?? W
    if (next !== null) setCursorX((sx(next) / W) * width)
  }

  const hoverRows =
    hover === null
      ? []
      : data.lines.map((l, i) => ({ line: l, color: lineColor(i, l.isTarget), p: l.points.find((p) => p.offset === hover) }))
  const wrapWidth = wrapRef.current?.clientWidth ?? W
  const tipLeft = cursorX > wrapWidth * 0.55

  return (
    <div>
      <div ref={wrapRef} className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full select-none rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          role="img"
          tabIndex={0}
          aria-label={`Normalized price paths, 100 = peak close, ${preSessions} sessions before to ${postSessions} after the peak. Use left and right arrow keys to inspect sessions.`}
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
          onKeyDown={onKey}
          onBlur={() => setHover(null)}
        >
          {/* grid + axes */}
          {yTicks.map((t) => (
            <g key={`y${t}`}>
              <line x1={M.l} x2={W - M.r} y1={sy(t)} y2={sy(t)} stroke={GRID} strokeWidth={1} />
              <text x={M.l - 6} y={sy(t) + 3.5} textAnchor="end" fontSize={11} fill={AXIS_TEXT} style={{ fontVariantNumeric: 'tabular-nums' }}>
                {t}
              </text>
            </g>
          ))}
          {xTicks.map((t) => (
            <g key={`x${t}`}>
              <line x1={sx(t)} x2={sx(t)} y1={H - M.b} y2={H - M.b + 4} stroke={GRID} />
              <text x={sx(t)} y={H - M.b + 16} textAnchor="middle" fontSize={11} fill={AXIS_TEXT} style={{ fontVariantNumeric: 'tabular-nums' }}>
                {t > 0 ? `+${t}` : t === 0 ? 'T0' : t}
              </text>
            </g>
          ))}
          <line x1={M.l} x2={W - M.r} y1={H - M.b} y2={H - M.b} stroke={GRID} />

          {/* reference lines */}
          {yMin <= 100 && yMax >= 100 && (
            <g>
              <line x1={M.l} x2={W - M.r} y1={sy(100)} y2={sy(100)} stroke={AXIS_TEXT} strokeOpacity={0.6} strokeDasharray="4 4" />
              <text x={W - M.r - 4} y={sy(100) - 5} textAnchor="end" fontSize={10.5} fill={AXIS_TEXT}>peak level (100)</text>
            </g>
          )}
          {yMin <= 80 && yMax >= 80 && (
            <g>
              <line x1={M.l} x2={W - M.r} y1={sy(80)} y2={sy(80)} stroke={THRESHOLD} strokeOpacity={0.75} strokeDasharray="6 4" />
              <text x={W - M.r - 4} y={sy(80) - 5} textAnchor="end" fontSize={10.5} fill={THRESHOLD}>−20% bear threshold</text>
            </g>
          )}
          <line x1={sx(0)} x2={sx(0)} y1={M.t} y2={H - M.b} stroke={TARGET_COLOR} strokeOpacity={0.5} />
          <text x={sx(0) + 5} y={M.t + 11} fontSize={10.5} fill={TARGET_COLOR}>Peak (T0)</text>

          {rallyBands.map(({ r, a, b }) => (
            <rect
              key={`rb-${r.lowDate}`}
              x={sx(Math.max(a, xMin))}
              y={M.t}
              width={Math.max(1, sx(Math.min(b, xMax)) - sx(Math.max(a, xMin)))}
              height={H - M.t - M.b}
              fill={r.status === 'confirmed' ? '#5BC6A2' : r.status === 'ongoing' ? '#6BA7FF' : '#92A1B5'}
              fillOpacity={0.09}
            >
              <title>{`${r.status} rally ${r.lowDate} → ${r.highDate}: +${(r.amplitude * 100).toFixed(1)}% in ${r.durationSessions} sessions`}</title>
            </rect>
          ))}

          {/* historical first, target last so it draws on top */}
          {paths
            .map((d, i) => ({ d, i, line: data.lines[i] }))
            .sort((a, b) => Number(a.line.isTarget) - Number(b.line.isTarget))
            .map(({ d, i, line }) => (
              <path
                key={line.episodeId}
                d={d}
                fill="none"
                stroke={lineColor(i, line.isTarget)}
                strokeWidth={line.isTarget ? 2.75 : 1.4}
                strokeOpacity={line.isTarget ? 1 : 0.8}
                strokeLinejoin="round"
              />
            ))}

          {data.lines.map((line, i) => {
            if (line.recoveryOffset === null || line.recoveryOffset > xMax) return null
            const p = line.points.find((q) => q.offset === line.recoveryOffset)
            if (!p) return null
            return (
              <circle key={`r-${line.episodeId}`} cx={sx(p.offset)} cy={sy(p.normalized)} r={4.5} fill="#0A101B" stroke={lineColor(i, line.isTarget)} strokeWidth={2}>
                <title>{`${line.label}: recovered ${p.date} (+${p.offset} sessions)`}</title>
              </circle>
            )
          })}
          {targetEvents.map((ev) => (
            <g key={`e-${ev.id}`}>
              <rect x={sx(ev.offset) - 2} y={H - M.b - 12} width={4} height={12} fill="#E7BC74" rx={1} />
              <title>{`${ev.eventDate} — ${ev.title}`}</title>
            </g>
          ))}

          {hover !== null && (
            <g>
              <line x1={sx(hover)} x2={sx(hover)} y1={M.t} y2={H - M.b} stroke="#E6EDF7" strokeOpacity={0.35} />
              {hoverRows.map(({ p, color, line }) =>
                p ? <circle key={`h-${line.episodeId}`} cx={sx(p.offset)} cy={sy(p.normalized)} r={line.isTarget ? 4 : 3} fill={color} stroke="#0A101B" strokeWidth={1.5} /> : null,
              )}
            </g>
          )}
        </svg>

        {hover !== null && (
          <div
            className="pointer-events-none absolute top-2 z-10 min-w-[16rem] rounded border border-border bg-[#0E1624]/95 p-2 text-xs shadow-lg"
            style={tipLeft ? { right: wrapWidth - cursorX + 12 } : { left: cursorX + 12 }}
          >
            <div className="mb-1.5 font-semibold tabular-nums text-foreground">
              {hover === 0 ? 'Peak (T0)' : `T${hover > 0 ? '+' : ''}${hover} sessions`}
            </div>
            <table className="w-full tabular-nums">
              <tbody>
                {hoverRows.map(({ line, color, p }) => (
                  <tr key={line.episodeId} className={line.isTarget ? 'font-semibold' : ''}>
                    <td className="pr-2 align-top">
                      <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: color }} />
                      <span className="text-muted-foreground">{line.episode.peakDate}</span>
                    </td>
                    {p ? (
                      <>
                        <td className="pr-2 text-muted-foreground">{p.date}</td>
                        <td className="pr-2 text-right">{num(p.close, 2)}</td>
                        <td className={`text-right ${p.normalized >= 100 ? 'text-positive' : 'text-negative'}`}>
                          {p.normalized >= 100 ? '+' : '−'}
                          {Math.abs(p.normalized - 100).toFixed(1)}%
                        </td>
                      </>
                    ) : (
                      <td colSpan={3} className="text-muted-foreground">no observation</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
        {data.lines.map((l, i) => (
          <span key={l.episodeId} className="flex items-center gap-1.5">
            <span className="inline-block w-5 rounded-full" style={{ background: lineColor(i, l.isTarget), height: l.isTarget ? 3 : 2 }} />
            <span className={l.isTarget ? 'font-semibold text-foreground' : 'text-muted-foreground'}>
              {l.label}
              {l.isTarget ? ' · target' : ''}
            </span>
          </span>
        ))}
        <span className="ml-auto flex items-center gap-3 text-muted-foreground">
          <span>
            <span className="mr-1 inline-block h-2.5 w-3 rounded-sm bg-[#5BC6A2]/30 align-middle" />rally (target: confirmed / <span className="text-primary">ongoing</span> / terminal)
          </span>
          <span>○ recovery</span>
          <span><span className="mr-1 inline-block h-2.5 w-1 rounded-sm bg-[#E7BC74] align-middle" />event</span>
          <span>hover or ←/→ to inspect</span>
        </span>
      </div>
    </div>
  )
}

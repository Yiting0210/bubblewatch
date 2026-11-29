/**
 * Dependency-free SVG chart of normalized episode paths (100 = peak close),
 * x = trading sessions from peak. Missing sessions are gaps; nothing is
 * interpolated. Hover shows exact dates and original closes from the API.
 */

import { useMemo, useState } from 'react'
import type { AnalysisResponse } from '../../lib/api'
import { num } from '../../lib/api'

export const LINE_COLORS = ['#f97316', '#38bdf8', '#a78bfa', '#4ade80', '#f472b6', '#facc15', '#94a3b8', '#2dd4bf']

const W = 900
const H = 380
const M = { l: 48, r: 16, t: 16, b: 36 }

export function NormalizedChart({ data }: { data: AnalysisResponse }) {
  const [hover, setHover] = useState<number | null>(null)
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
    const pad = (hi - lo) * 0.05 || 5
    return { yMin: Math.max(0, lo - pad), yMax: hi + pad }
  }, [data])

  const sx = (x: number) => M.l + ((x - xMin) / Math.max(1, xMax - xMin)) * (W - M.l - M.r)
  const sy = (y: number) => M.t + (1 - (y - yMin) / (yMax - yMin)) * (H - M.t - M.b)

  const paths = data.lines.map((line) => {
    let d = ''
    let prev: number | null = null
    for (const p of line.points) {
      d += `${prev !== null && p.offset === prev + 1 ? 'L' : 'M'}${sx(p.offset).toFixed(1)},${sy(p.normalized).toFixed(1)}`
      prev = p.offset
    }
    return d
  })

  const yTicks = useMemo(() => {
    const step = (yMax - yMin) / 5
    return Array.from({ length: 6 }, (_, i) => yMin + i * step)
  }, [yMin, yMax])
  const xTicks = useMemo(() => {
    const ticks = [xMin, 0, xMax]
    const span = xMax - xMin
    const step = span > 600 ? 250 : span > 200 ? 60 : 30
    for (let x = Math.ceil(xMin / step) * step; x <= xMax; x += step) if (!ticks.includes(x)) ticks.push(x)
    return ticks.sort((a, b) => a - b)
  }, [xMin, xMax])

  const targetEvents = data.events.filter((e) => e.episodeId === data.target.id)

  function onMove(evt: React.MouseEvent<SVGSVGElement>) {
    const rect = evt.currentTarget.getBoundingClientRect()
    const x = ((evt.clientX - rect.left) / rect.width) * W
    const off = Math.round(xMin + ((x - M.l) / (W - M.l - M.r)) * (xMax - xMin))
    setHover(off < xMin || off > xMax ? null : off)
  }

  const hoverRows =
    hover === null
      ? []
      : data.lines.map((l, i) => ({ line: l, color: LINE_COLORS[i % LINE_COLORS.length], p: l.points.find((p) => p.offset === hover) }))

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto select-none"
        role="img"
        aria-label="Normalized price paths aligned by trading sessions from peak"
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={M.l} x2={W - M.r} y1={sy(t)} y2={sy(t)} stroke="currentColor" strokeOpacity={0.08} />
            <text x={M.l - 6} y={sy(t) + 4} textAnchor="end" fontSize={11} fill="currentColor" fillOpacity={0.6}>
              {t.toFixed(0)}
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <text key={t} x={sx(t)} y={H - 14} textAnchor="middle" fontSize={11} fill="currentColor" fillOpacity={0.6}>
            {t > 0 ? `+${t}` : t}
          </text>
        ))}
        <text x={W - M.r} y={H - 2} textAnchor="end" fontSize={10} fill="currentColor" fillOpacity={0.5}>
          trading sessions from peak
        </text>
        {yMin <= 100 && yMax >= 100 && (
          <line x1={M.l} x2={W - M.r} y1={sy(100)} y2={sy(100)} stroke="currentColor" strokeOpacity={0.35} strokeDasharray="4 4" />
        )}
        {yMin <= 80 && yMax >= 80 && (
          <line x1={M.l} x2={W - M.r} y1={sy(80)} y2={sy(80)} stroke="#ef4444" strokeOpacity={0.35} strokeDasharray="2 4" />
        )}
        <line x1={sx(0)} x2={sx(0)} y1={M.t} y2={H - M.b} stroke="currentColor" strokeOpacity={0.4} />
        <text x={sx(0) + 4} y={M.t + 10} fontSize={10} fill="currentColor" fillOpacity={0.7}>peak</text>

        {paths.map((d, i) => {
          const line = data.lines[i]
          return (
            <path
              key={line.episodeId}
              d={d}
              fill="none"
              stroke={LINE_COLORS[i % LINE_COLORS.length]}
              strokeWidth={line.isTarget ? 2.4 : 1.3}
              strokeOpacity={line.isTarget ? 1 : 0.85}
            />
          )
        })}
        {data.lines.map((line, i) => {
          if (line.recoveryOffset === null || line.recoveryOffset > xMax) return null
          const p = line.points.find((q) => q.offset === line.recoveryOffset)
          if (!p) return null
          return (
            <circle key={`r-${line.episodeId}`} cx={sx(p.offset)} cy={sy(p.normalized)} r={4} fill="none" stroke={LINE_COLORS[i % LINE_COLORS.length]} strokeWidth={2}>
              <title>{`Recovery ${p.date} (+${p.offset} sessions)`}</title>
            </circle>
          )
        })}
        {targetEvents.map((ev) => (
          <g key={`e-${ev.id}`}>
            <line x1={sx(ev.offset)} x2={sx(ev.offset)} y1={H - M.b} y2={H - M.b - 10} stroke="#eab308" strokeWidth={2} />
            <title>{`${ev.eventDate} — ${ev.title}`}</title>
          </g>
        ))}
        {hover !== null && <line x1={sx(hover)} x2={sx(hover)} y1={M.t} y2={H - M.b} stroke="currentColor" strokeOpacity={0.3} />}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute right-2 top-2 rounded-md border border-border bg-card/95 p-2 text-xs shadow">
          <div className="mb-1 font-medium">Session {hover > 0 ? `+${hover}` : hover}</div>
          {hoverRows.map(({ line, color, p }) => (
            <div key={line.episodeId} className="flex items-center gap-2">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: color }} />
              <span className="text-muted-foreground">{line.label}:</span>
              {p ? (
                <span>
                  {p.date} · close {num(p.close, 2)} · {p.normalized.toFixed(1)}
                </span>
              ) : (
                <span className="text-muted-foreground">no data</span>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {data.lines.map((l, i) => (
          <span key={l.episodeId} className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4" style={{ background: LINE_COLORS[i % LINE_COLORS.length], height: l.isTarget ? 3 : 2 }} />
            {l.isTarget ? <strong>{l.label} (target)</strong> : l.label}
          </span>
        ))}
        <span className="text-muted-foreground">○ recovery · <span className="text-yellow-500">▮</span> event (target) · red dashed = −20%</span>
      </div>
    </div>
  )
}

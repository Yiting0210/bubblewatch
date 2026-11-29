// Downloads a dated snapshot of each catalog series from FRED into ./data
// (gitignored; never committed). Runs as `prebuild`, or by hand:
//   npm run fetch-data
// The worker bundles the CSV (server-only import), so no price file is
// served as a public static asset and the app does not depend on FRED
// accepting requests from Cloudflare Workers at runtime.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

// Single source of truth: the `id: '...'` entries of SERIES in src/data/catalog.ts.
const catalog = readFileSync(new URL('../src/data/catalog.ts', import.meta.url), 'utf8')
const SERIES = [...catalog.matchAll(/^\s+id: '([A-Z0-9]+)',\r?$/gm)].map((m) => m[1])
if (SERIES.length === 0) throw new Error('No series ids found in src/data/catalog.ts')

mkdirSync(new URL('../data/', import.meta.url), { recursive: true })
for (const id of SERIES) {
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`
  const res = await fetch(url, { headers: { 'User-Agent': 'BubbleWatch-research/0.1 (non-commercial)' } })
  if (!res.ok) throw new Error(`${id}: HTTP ${res.status}`)
  const text = await res.text()
  if (!text.startsWith('observation_date,')) throw new Error(`${id}: unexpected format`)
  writeFileSync(new URL(`../data/${id}.csv`, import.meta.url), text)
  writeFileSync(
    new URL(`../data/${id}.meta.json`, import.meta.url),
    JSON.stringify({ id, url, retrievedAt: new Date().toISOString(), bytes: text.length }, null, 2),
  )
  console.log(`${id}: ${text.split('\n').length - 2} rows → data/${id}.csv`)
}

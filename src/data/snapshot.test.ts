/**
 * The local data snapshot must match the committed manifest (review P2 #14).
 * If this fails, ./data changed: run `npm run fetch-data` deliberately, check the
 * golden tests, and commit src/data/snapshot.json — never refresh data silently.
 */
import { describe, expect, it } from 'vitest'
import { SERIES } from './catalog'
import snapshot from './snapshot.json'

const csvFiles = import.meta.glob<string>('../../data/*.csv', { query: '?raw', import: 'default', eager: true })

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

describe('data snapshot', () => {
  it.each(SERIES.map((s) => s.id))('%s matches src/data/snapshot.json', async (id) => {
    const entry = (snapshot.series as Record<string, { sha256: string; lastDate: string }>)[id]
    expect(entry, `${id} missing from snapshot.json`).toBeDefined()
    const csv = csvFiles[`../../data/${id}.csv`]
    expect(csv, `data/${id}.csv missing — run npm run fetch-data`).toBeDefined()
    expect(await sha256(csv), `data/${id}.csv differs from snapshot.json (last date there: ${entry.lastDate})`).toBe(entry.sha256)
  })
})

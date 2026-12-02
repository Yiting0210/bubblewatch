/**
 * Curated macro events. Each entry was checked against its official source
 * URL (title/date/decision text) on 2026-11-28. Dates are announcement dates
 * as stated in the source. Events are context only: they never define
 * episode boundaries and no causal effect on prices is claimed.
 *
 * The data lives in events.json so the app and the Python research module
 * (research/) read the same single source.
 */

import events from './events.json'

export type EventCategory = 'monetary' | 'fiscal' | 'credit' | 'trade/tariff' | 'geopolitical' | 'energy' | 'industry'

export interface MacroEvent {
  id: string
  eventDate: string
  announcementDate: string | null
  region: 'US' | 'JP'
  category: EventCategory
  title: string
  description: string
  sourceUrl: string
  relatedMarkets: string[]
}

export const MACRO_EVENTS = events as MacroEvent[]

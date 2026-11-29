/**
 * Curated macro events. Each entry was checked against its official source
 * URL (title/date/decision text) on 2026-11-28. Dates are announcement dates
 * as stated in the source. Events are context only: they never define
 * episode boundaries and no causal effect on prices is claimed.
 */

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

export const MACRO_EVENTS: MacroEvent[] = [
  {
    id: 'fed-2001-01-03',
    eventDate: '2001-01-03',
    announcementDate: '2001-01-03',
    region: 'US',
    category: 'monetary',
    title: 'FOMC cuts federal funds target by 50 bp to 6%',
    description: 'Unscheduled FOMC action lowering the federal funds rate target by 50 basis points to 6 percent.',
    sourceUrl: 'https://www.federalreserve.gov/boarddocs/press/general/2001/20010103/',
    relatedMarkets: ['NASDAQCOM', 'SP500', 'NIKKEI225'],
  },
  {
    id: 'fed-2008-09-14',
    eventDate: '2008-09-14',
    announcementDate: '2008-09-14',
    region: 'US',
    category: 'credit',
    title: 'Federal Reserve expands liquidity facilities',
    description: 'Federal Reserve Board announces several initiatives to provide additional support to financial markets, including enhancements to existing liquidity facilities.',
    sourceUrl: 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20080914a.htm',
    relatedMarkets: ['NASDAQCOM', 'SP500', 'NIKKEI225'],
  },
  {
    id: 'fed-2008-12-16',
    eventDate: '2008-12-16',
    announcementDate: '2008-12-16',
    region: 'US',
    category: 'monetary',
    title: 'FOMC sets federal funds target range at 0 to 1/4%',
    description: 'The FOMC establishes a target range for the federal funds rate of 0 to 1/4 percent.',
    sourceUrl: 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20081216b.htm',
    relatedMarkets: ['NASDAQCOM', 'SP500', 'NIKKEI225'],
  },
  {
    id: 'boj-2013-04-04',
    eventDate: '2013-04-04',
    announcementDate: '2013-04-04',
    region: 'JP',
    category: 'monetary',
    title: 'BOJ introduces Quantitative and Qualitative Monetary Easing',
    description: 'Bank of Japan introduces QQE, aiming to double the monetary base and JGB holdings to reach its 2% price stability target.',
    sourceUrl: 'https://www.boj.or.jp/en/mopo/mpmdeci/mpr_2013/k130404a.pdf',
    relatedMarkets: ['NIKKEI225'],
  },
  {
    id: 'boj-2016-01-29',
    eventDate: '2016-01-29',
    announcementDate: '2016-01-29',
    region: 'JP',
    category: 'monetary',
    title: 'BOJ introduces a negative interest rate',
    description: 'Bank of Japan introduces QQE with a Negative Interest Rate, decided by a 5-4 majority vote.',
    sourceUrl: 'https://www.boj.or.jp/en/mopo/mpmdeci/mpr_2016/k160129a.pdf',
    relatedMarkets: ['NIKKEI225'],
  },
  {
    id: 'fed-2020-03-03',
    eventDate: '2020-03-03',
    announcementDate: '2020-03-03',
    region: 'US',
    category: 'monetary',
    title: 'FOMC cuts target range by 1/2 point to 1–1¼%',
    description: 'Intermeeting FOMC cut of the federal funds target range by 1/2 percentage point to 1 to 1-1/4 percent.',
    sourceUrl: 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20200303a.htm',
    relatedMarkets: ['NASDAQCOM', 'SP500', 'NIKKEI225'],
  },
  {
    id: 'fed-2020-03-15',
    eventDate: '2020-03-15',
    announcementDate: '2020-03-15',
    region: 'US',
    category: 'monetary',
    title: 'FOMC lowers target range to 0 to 1/4%',
    description: 'The FOMC lowers the federal funds target range to 0 to 1/4 percent.',
    sourceUrl: 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20200315a.htm',
    relatedMarkets: ['NASDAQCOM', 'SP500', 'NIKKEI225'],
  },
  {
    id: 'fed-2022-03-16',
    eventDate: '2022-03-16',
    announcementDate: '2022-03-16',
    region: 'US',
    category: 'monetary',
    title: 'FOMC raises target range to 1/4 to 1/2%',
    description: 'First increase of the tightening cycle: the FOMC raises the federal funds target range to 1/4 to 1/2 percent.',
    sourceUrl: 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20220316a.htm',
    relatedMarkets: ['NASDAQCOM', 'SP500', 'NIKKEI225'],
  },
  {
    id: 'boj-2024-03-19',
    eventDate: '2024-03-19',
    announcementDate: '2024-03-19',
    region: 'JP',
    category: 'monetary',
    title: 'BOJ ends negative interest rate policy',
    description: 'Bank of Japan changes its policy framework; it will encourage the overnight call rate to remain at around 0 to 0.1 percent.',
    sourceUrl: 'https://www.boj.or.jp/en/mopo/mpmdeci/mpr_2024/k240319a.pdf',
    relatedMarkets: ['NIKKEI225'],
  },
  {
    id: 'boj-2024-07-31',
    eventDate: '2024-07-31',
    announcementDate: '2024-07-31',
    region: 'JP',
    category: 'monetary',
    title: 'BOJ raises policy rate to around 0.25%',
    description: 'Bank of Japan sets the overnight call rate at around 0.25 percent (7-2 vote) and plans to reduce JGB purchases.',
    sourceUrl: 'https://www.boj.or.jp/en/mopo/mpmdeci/mpr_2024/k240731a.pdf',
    relatedMarkets: ['NIKKEI225'],
  },
  {
    id: 'fed-2024-09-18',
    eventDate: '2024-09-18',
    announcementDate: '2024-09-18',
    region: 'US',
    category: 'monetary',
    title: 'FOMC cuts target range by 1/2 point to 4¾–5%',
    description: 'The FOMC lowers the federal funds target range by 1/2 percentage point to 4-3/4 to 5 percent.',
    sourceUrl: 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20240918a.htm',
    relatedMarkets: ['NASDAQCOM', 'SP500', 'NIKKEI225'],
  },
  {
    id: 'boj-2025-01-24',
    eventDate: '2025-01-24',
    announcementDate: '2025-01-24',
    region: 'JP',
    category: 'monetary',
    title: 'BOJ raises policy rate to around 0.5%',
    description: 'Bank of Japan sets the overnight call rate at around 0.5 percent (8-1 vote).',
    sourceUrl: 'https://www.boj.or.jp/en/mopo/mpmdeci/mpr_2025/k250124a.pdf',
    relatedMarkets: ['NIKKEI225'],
  },
]

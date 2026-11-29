/**
 * Golden regression tests on the REAL FRED snapshot (needs `npm run fetch-data`).
 * Values were computed once (2026-11-29) and sanity-checked against market history
 * (e.g. NASDAQ entered a bear market on 2022-03-07; COVID low 2020-03-23).
 * A refactor that changes any of them must be a deliberate, documented decision.
 */
import { describe, expect, it } from 'vitest'
import { findSeries, loadSeries } from '../data/catalog'
import { drawdownProfile } from './drawdown'
import { detectEpisodes } from './episodes'
import { detectRallies } from './rallies'
import { rallyContext } from './rally-context'

// Same loading path as the worker (bundled snapshot).
const obs = (await loadSeries(findSeries('NASDAQCOM')!)).observations
const eps = detectEpisodes('NASDAQCOM', obs).episodes
const ep = (id: string) => eps.find((e) => e.id === id)!

describe('NASDAQ golden values', () => {
  it('major episodes unchanged (count and key peaks)', () => {
    expect(eps).toHaveLength(13)
    expect(ep('NASDAQCOM:2000-03-10')).toMatchObject({ lowDate: '2002-10-09', recoveryDate: '2015-04-23' })
  })

  it('2000-03-10: time to 10/20/30/50% and worst rolling returns', () => {
    const p = drawdownProfile(obs, ep('NASDAQCOM:2000-03-10'))
    expect(p.milestones.map((m) => [m.sessions, m.date])).toEqual([
      [14, '2000-03-30'],
      [23, '2000-04-12'],
      [25, '2000-04-14'],
      [197, '2000-12-19'],
    ])
    expect(p.worstRolling.map((w) => [+w.return!.toFixed(4), w.endDate])).toEqual([
      [-0.253, '2000-04-14'],
      [-0.2737, '2000-04-14'],
      [-0.3078, '2000-04-14'],
    ])
  })

  it('2021-11-19: bear threshold on 2022-03-07, 50% never reached', () => {
    const p = drawdownProfile(obs, ep('NASDAQCOM:2021-11-19'))
    expect(p.milestones.map((m) => m.date)).toEqual(['2022-01-19', '2022-03-07', '2022-06-13', null])
    expect(p.velocity.map((v) => v.ppPerSession && +v.ppPerSession.toFixed(3))).toEqual([0.25, 0.313, 0.147, null])
  })

  it('2021-11-19 rallies at 10%: context of the first rally', () => {
    const e = ep('NASDAQCOM:2021-11-19')
    const r = detectRallies(obs, e, 0.1)
    const c = rallyContext(obs, e, r)
    expect(r).toHaveLength(5)
    expect([r[0].lowDate, r[0].highDate, +r[0].amplitude.toFixed(4)]).toEqual(['2022-03-14', '2022-03-29', 0.162])
    expect([+c[0].precedingDecline.toFixed(4), +c[0].subsequentDecline!.toFixed(4), c[0].newLowFollows]).toEqual([-0.2165, -0.2718, true])
  })

  it('2020-02-19: single terminal rally, no lower low afterwards', () => {
    const e = ep('NASDAQCOM:2020-02-19')
    const r = detectRallies(obs, e, 0.1)
    const c = rallyContext(obs, e, r)
    expect(r.map((x) => x.status)).toEqual(['terminal'])
    expect(c[0]).toMatchObject({ subsequentDecline: null, newLowFollows: false })
    expect(drawdownProfile(obs, e).milestones[2].date).toBe('2020-03-23')
  })
})

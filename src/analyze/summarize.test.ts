import { describe, expect, it } from 'vitest'
import type { ContextItem, Match, Snapshot } from '../domain/types.js'
import { computeTotals, countByKind, groupByTier, sortWithMatches } from './summarize.js'

const item = (overrides: Partial<ContextItem> & Pick<ContextItem, 'id'>): ContextItem => ({
  label: overrides.id,
  kind: 'skill',
  tier: 'metadata',
  scope: 'user',
  preloaded: { bytes: 0, tokens: 10 },
  deferred: { bytes: 100, tokens: 500 },
  triggerTerms: [],
  triggerPhrases: [],
  modelInvocable: true,
  warnings: [],
  ...overrides
})

const snapshot: Snapshot = {
  cwd: '/p',
  claudeHome: '/h',
  version: null,
  unmeasured: [],
  warnings: [],
  scanned: [],
  items: [
    item({ id: 'rule-a', kind: 'rule', tier: 'always', deferred: { bytes: 0, tokens: 0 } }),
    item({ id: 'skill-a' }),
    item({ id: 'skill-b' }),
    item({ id: 'slash-a', tier: 'on-demand', preloaded: { bytes: 0, tokens: 0 } })
  ]
}

const match = (itemId: string, score: number): Match => ({
  itemId,
  score,
  strength: 'strong',
  hits: [],
  explicit: false
})

describe('groupByTier', () => {
  it('produces one group per tier in a fixed order', () => {
    expect(groupByTier(snapshot).map((group) => group.tier)).toEqual([
      'always',
      'metadata',
      'on-demand'
    ])
  })

  it('sums each tier independently', () => {
    const groups = groupByTier(snapshot)
    expect(groups[1]?.preloaded.tokens).toBe(20)
    expect(groups[1]?.deferred.tokens).toBe(1000)
    expect(groups[2]?.preloaded.tokens).toBe(0)
  })
})

describe('computeTotals', () => {
  it('counts everything already in the prompt', () => {
    const totals = computeTotals(snapshot, new Map())
    expect(totals.preloaded.tokens).toBe(30)
    expect(totals.itemCount).toBe(4)
  })

  it('counts only triggered items toward would-load', () => {
    const matches = new Map([['skill-a', match('skill-a', 0.6)]])
    const totals = computeTotals(snapshot, matches)
    expect(totals.wouldLoad.tokens).toBe(500)
  })

  it('treats untriggered deferred cost as untapped', () => {
    const matches = new Map([['skill-a', match('skill-a', 0.6)]])
    const totals = computeTotals(snapshot, matches)
    expect(totals.untapped.tokens).toBe(1000)
  })

  it('reports no would-load when nothing matches', () => {
    expect(computeTotals(snapshot, new Map()).wouldLoad.tokens).toBe(0)
  })
})

describe('sortWithMatches', () => {
  it('floats stronger matches above weaker ones', () => {
    const matches = new Map([
      ['skill-b', match('skill-b', 0.9)],
      ['skill-a', match('skill-a', 0.3)]
    ])
    const sorted = sortWithMatches(snapshot.items, matches)
    expect(sorted[0]?.id).toBe('skill-b')
  })

  it('falls back to kind then label when scores tie', () => {
    const sorted = sortWithMatches(snapshot.items, new Map())
    expect(sorted.map((entry) => entry.id)).toEqual(['rule-a', 'skill-a', 'skill-b', 'slash-a'])
  })
})

describe('countByKind', () => {
  it('tallies items per kind', () => {
    expect(countByKind(snapshot.items).get('skill')).toBe(3)
    expect(countByKind(snapshot.items).get('rule')).toBe(1)
  })
})

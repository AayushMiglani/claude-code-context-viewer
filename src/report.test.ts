import { describe, expect, it } from 'vitest'
import type { ContextItem, Snapshot } from './domain/types.js'
import { extractQuotedPhrases, tokenize } from './analyze/tokenize.js'
import { renderJsonReport, renderTextReport } from './report.js'

const description = 'Test-driven development for features and bugs.'

const skill: ContextItem = {
  id: 'skill:tdd',
  label: 'tdd',
  kind: 'skill',
  tier: 'metadata',
  scope: 'user',
  detail: description,
  preloaded: { bytes: 50, tokens: 15 },
  deferred: { bytes: 4096, tokens: 900 },
  triggerTerms: tokenize(`tdd ${description}`),
  triggerPhrases: extractQuotedPhrases(description),
  modelInvocable: true,
  warnings: []
}

const rule: ContextItem = {
  id: 'rule:style.md',
  label: 'style.md',
  kind: 'rule',
  tier: 'always',
  scope: 'user',
  preloaded: { bytes: 1200, tokens: 330 },
  deferred: { bytes: 0, tokens: 0 },
  triggerTerms: [],
  triggerPhrases: [],
  modelInvocable: true,
  warnings: []
}

const snapshot: Snapshot = {
  cwd: '/Users/dev/app',
  claudeHome: '/Users/dev/.claude',
  version: '2.1.231',
  unmeasured: [{ label: 'built-in skills', why: 'compiled into the binary' }],
  items: [rule, skill],
  warnings: [{ code: 'phantom-agent-reference', message: 'style.md names a missing agent' }],
  scanned: ['/Users/dev/.claude/skills']
}

describe('renderTextReport', () => {
  it('reports the working directory and version', () => {
    const text = renderTextReport(snapshot, '')
    expect(text).toContain('cwd: /Users/dev/app')
    expect(text).toContain('claude code: 2.1.231')
  })

  it('prints a block per tier with its subtitle', () => {
    const text = renderTextReport(snapshot, '')
    expect(text).toContain('ALWAYS PRELOADED')
    expect(text).toContain('no matter what you type')
    expect(text).toContain('ON DEMAND ONLY')
  })

  it('omits the message section when there is no message', () => {
    expect(renderTextReport(snapshot, '')).not.toContain('would additionally load')
  })

  it('lists what a message would pull in', () => {
    const text = renderTextReport(snapshot, 'test driven work on features')
    expect(text).toContain('would additionally load')
    expect(text).toContain('tdd')
  })

  it('says so explicitly when nothing matches', () => {
    const text = renderTextReport(snapshot, 'completely unrelated zebra content')
    expect(text).toContain('nothing above the matching threshold')
  })

  it('includes inconsistencies with their codes', () => {
    const text = renderTextReport(snapshot, '')
    expect(text).toContain('[phantom-agent-reference]')
  })

  it('always discloses what was not counted', () => {
    const text = renderTextReport(snapshot, '')
    expect(text).toContain('NOT COUNTED ABOVE')
    expect(text).toContain('built-in skills')
  })
})

describe('renderJsonReport', () => {
  it('emits parseable JSON with totals, tiers, items and matches', () => {
    const parsed = JSON.parse(renderJsonReport(snapshot, 'test driven work on features'))
    expect(parsed.cwd).toBe('/Users/dev/app')
    expect(parsed.tiers).toHaveLength(3)
    expect(parsed.items).toHaveLength(2)
    expect(parsed.totals.preloaded.tokens).toBe(345)
    expect(parsed.matches[0].itemId).toBe('skill:tdd')
  })

  it('emits an empty match list for an empty message', () => {
    const parsed = JSON.parse(renderJsonReport(snapshot, ''))
    expect(parsed.matches).toEqual([])
    expect(parsed.totals.wouldLoad.tokens).toBe(0)
  })
})

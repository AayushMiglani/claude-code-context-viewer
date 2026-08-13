import { describe, expect, it } from 'vitest'
import type { ContextItem, LoadTier } from '../domain/types.js'
import { extractQuotedPhrases, tokenize } from './tokenize.js'
import { buildTriggerIndex, matchMessage, parseSlashCommand } from './match.js'

const skill = (
  label: string,
  description: string,
  overrides: Partial<ContextItem> = {}
): ContextItem => ({
  id: `skill:${label}`,
  label,
  kind: 'skill',
  tier: 'metadata' as LoadTier,
  scope: 'user',
  preloaded: { bytes: 0, tokens: 20 },
  deferred: { bytes: 4096, tokens: 900 },
  triggerTerms: tokenize(`${label} ${description}`),
  triggerPhrases: extractQuotedPhrases(description),
  modelInvocable: true,
  warnings: [],
  ...overrides
})

const TDD = skill('tdd', 'Test-driven development. Use when the user mentions "red-green-refactor".')
const DEBUG = skill(
  'diagnosing-bugs',
  'Diagnosis loop for hard bugs and performance regressions. Use when the user reports something broken or slow.'
)
const SLASH_ONLY = skill('wayfinder', 'Plan a huge chunk of work as decision tickets.', {
  tier: 'on-demand',
  modelInvocable: false
})
const RULE = skill('coding-style.md', 'immutability and testing rules', {
  kind: 'rule',
  tier: 'always',
  deferred: { bytes: 0, tokens: 0 }
})

const indexes = [TDD, DEBUG, SLASH_ONLY, RULE].map(buildTriggerIndex)

describe('parseSlashCommand', () => {
  it('reads a leading slash command', () => {
    expect(parseSlashCommand('/tdd add a test')).toBe('tdd')
    expect(parseSlashCommand('  /sentry:sentry-debug-issue')).toBe('sentry:sentry-debug-issue')
  })

  it('ignores slashes that are not leading', () => {
    expect(parseSlashCommand('look at src/foo.ts')).toBeNull()
    expect(parseSlashCommand('')).toBeNull()
  })
})

describe('matchMessage', () => {
  it('returns nothing for an empty message', () => {
    expect(matchMessage(indexes, '   ')).toEqual([])
  })

  it('matches once two independent description terms line up', () => {
    const matches = matchMessage(indexes, 'test driven work on the parser')
    expect(matches.map((match) => match.itemId)).toContain('skill:tdd')
  })

  it('ignores a single common word, which is not enough evidence on its own', () => {
    // Deliberate calibration: one shared word would otherwise light up half the list.
    const matches = matchMessage(indexes, 'write a test for the parser')
    expect(matches).toEqual([])
  })

  it('matches on the skill name itself', () => {
    const matches = matchMessage(indexes, 'use tdd here')
    expect(matches.map((match) => match.itemId)).toContain('skill:tdd')
  })

  it('treats an exact quoted phrase as strong evidence', () => {
    const matches = matchMessage(indexes, 'lets do red-green-refactor on this module')
    const tdd = matches.find((match) => match.itemId === 'skill:tdd')
    expect(tdd?.strength).toBe('strong')
  })

  it('never matches slash-only skills without an explicit slash', () => {
    const matches = matchMessage(indexes, 'plan a huge chunk of work with decision tickets')
    expect(matches.map((match) => match.itemId)).not.toContain('skill:wayfinder')
  })

  it('reaches a slash-only skill when it is named explicitly, with certainty', () => {
    const matches = matchMessage(indexes, '/wayfinder')
    expect(matches).toHaveLength(1)
    expect(matches[0]?.itemId).toBe('skill:wayfinder')
    expect(matches[0]?.strength).toBe('certain')
    expect(matches[0]?.explicit).toBe(true)
  })

  it('resolves a plugin-namespaced slash command to the bare skill name', () => {
    const namespaced = [skill('sentry-debug-issue', 'Debug and fix a Sentry issue.')].map(
      buildTriggerIndex
    )
    const matches = matchMessage(namespaced, '/sentry:sentry-debug-issue')
    expect(matches[0]?.strength).toBe('certain')
  })

  it('excludes always-loaded items, which are already in the prompt', () => {
    const matches = matchMessage(indexes, 'testing and immutability')
    expect(matches.map((match) => match.itemId)).not.toContain('skill:coding-style.md')
  })

  it('sorts the strongest match first', () => {
    const matches = matchMessage(indexes, 'red-green-refactor a broken slow test')
    expect(matches.length).toBeGreaterThan(1)
    const scores = matches.map((match) => match.score)
    expect([...scores].sort((a, b) => b - a)).toEqual(scores)
  })

  it('keeps every score within 0..1', () => {
    const matches = matchMessage(indexes, 'test tdd red-green-refactor development driven user')
    for (const match of matches) {
      expect(match.score).toBeGreaterThan(0)
      expect(match.score).toBeLessThanOrEqual(1)
    }
  })

  it('reports which terms caused the match', () => {
    const matches = matchMessage(indexes, 'something is broken and slow')
    const debug = matches.find((match) => match.itemId === 'skill:diagnosing-bugs')
    expect(debug?.hits).toEqual(expect.arrayContaining(['broken']))
  })
})

import { describe, expect, it } from 'vitest'
import { extractQuotedPhrases, normalizeTerm, splitWords, tokenize } from './tokenize.js'

describe('normalizeTerm', () => {
  it('collapses simple plurals so test and tests index alike', () => {
    expect(normalizeTerm('tests')).toBe('test')
    expect(normalizeTerm('regressions')).toBe('regression')
  })

  it('converts -ies to -y', () => {
    expect(normalizeTerm('dependencies')).toBe('dependency')
  })

  it('leaves short words and double-s endings alone', () => {
    expect(normalizeTerm('css')).toBe('css')
    expect(normalizeTerm('progress')).toBe('progress')
    expect(normalizeTerm('status')).toBe('status')
  })
})

describe('splitWords', () => {
  it('splits on punctuation and on internal separators', () => {
    expect(splitWords('resume-ats-optimizer')).toEqual(['resume', 'ats', 'optimizer'])
    expect(splitWords('SKILL.md files!')).toEqual(['skill', 'md', 'files'])
  })
})

describe('tokenize', () => {
  it('drops stopwords but keeps meaningful short acronyms', () => {
    const terms = tokenize('Use the TDD loop to fix a CI failure')
    expect(terms).toContain('tdd')
    expect(terms).toContain('ci')
    expect(terms).toContain('failure')
    expect(terms).not.toContain('the')
    expect(terms).not.toContain('use')
  })

  it('returns each term once', () => {
    const terms = tokenize('test test testing tests')
    expect(terms.filter((term) => term === 'test')).toHaveLength(1)
  })

  it('handles empty input', () => {
    expect(tokenize('')).toEqual([])
  })
})

describe('extractQuotedPhrases', () => {
  it('pulls out double-quoted and backticked trigger phrases', () => {
    const phrases = extractQuotedPhrases(
      'Use when the user says "red-green-refactor" or mentions `shoehorn`.'
    )
    expect(phrases).toContain('red-green-refactor')
    expect(phrases).toContain('shoehorn')
  })

  it('returns nothing when there are no quoted spans', () => {
    expect(extractQuotedPhrases('plain description text')).toEqual([])
  })
})

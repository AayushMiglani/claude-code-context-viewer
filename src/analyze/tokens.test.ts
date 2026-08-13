import { describe, expect, it } from 'vitest'
import {
  estimateTokens,
  estimateTokensFromBytes,
  formatBytes,
  formatTokens,
  withFraming
} from './tokens.js'

describe('estimateTokens', () => {
  it('is zero for empty text', () => {
    expect(estimateTokens('')).toBe(0)
  })

  it('scales with length', () => {
    expect(estimateTokens('a'.repeat(370))).toBe(100)
    expect(estimateTokens('a'.repeat(37))).toBe(10)
  })

  it('rounds up so short strings never cost zero', () => {
    expect(estimateTokens('hi')).toBe(1)
  })
})

describe('estimateTokensFromBytes', () => {
  it('handles zero and negative sizes', () => {
    expect(estimateTokensFromBytes(0)).toBe(0)
    expect(estimateTokensFromBytes(-5)).toBe(0)
  })

  it('matches the character-based estimate for ASCII', () => {
    expect(estimateTokensFromBytes(370)).toBe(estimateTokens('a'.repeat(370)))
  })
})

describe('withFraming', () => {
  it('adds nothing to an empty block', () => {
    expect(withFraming(0)).toBe(0)
  })

  it('adds a fixed overhead to a non-empty block', () => {
    expect(withFraming(100)).toBe(108)
  })
})

describe('formatTokens', () => {
  it('prints small counts exactly', () => {
    expect(formatTokens(0)).toBe('0')
    expect(formatTokens(999)).toBe('999')
  })

  it('abbreviates thousands', () => {
    expect(formatTokens(1000)).toBe('1.0k')
    expect(formatTokens(156_000)).toBe('156.0k')
  })
})

describe('formatBytes', () => {
  it('picks a sensible unit', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2.0 KB')
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB')
  })
})

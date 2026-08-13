import { describe, expect, it } from 'vitest'
import { parseArgs, USAGE } from './cli.js'

describe('parseArgs', () => {
  it('defaults to the current directory and interactive mode', () => {
    const options = parseArgs([])
    expect(options.simulate).toBeNull()
    expect(options.json).toBe(false)
    expect(options.help).toBe(false)
    expect(options.layout.cwd).toBe(process.cwd())
  })

  it('reads --cwd', () => {
    expect(parseArgs(['--cwd', '/tmp/project']).layout.cwd).toBe('/tmp/project')
  })

  it('reads --claude-home so fixtures can be inspected', () => {
    expect(parseArgs(['--claude-home', '/tmp/fixture']).layout.rulesDir).toBe('/tmp/fixture/rules')
  })

  it('reads a quoted --simulate message', () => {
    expect(parseArgs(['--simulate', 'fix the auth bug']).simulate).toBe('fix the auth bug')
  })

  it('ignores a value-taking flag whose value is another flag', () => {
    expect(parseArgs(['--simulate', '--json']).simulate).toBeNull()
    expect(parseArgs(['--simulate', '--json']).json).toBe(true)
  })

  it('recognises boolean flags and both help spellings', () => {
    expect(parseArgs(['--json']).json).toBe(true)
    expect(parseArgs(['--help']).help).toBe(true)
    expect(parseArgs(['--h']).help).toBe(true)
  })

  it('ignores bare positional arguments', () => {
    expect(parseArgs(['some-noise', '--json']).json).toBe(true)
  })
})

describe('USAGE', () => {
  it('documents the three tiers a reader needs to distinguish', () => {
    expect(USAGE).toContain('ALWAYS PRELOADED')
    expect(USAGE).toContain('METADATA PRELOADED')
    expect(USAGE).toContain('ON DEMAND ONLY')
  })

  it('states that token counts are estimates', () => {
    expect(USAGE).toMatch(/estimates/)
  })
})

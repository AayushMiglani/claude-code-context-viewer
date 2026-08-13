import { describe, expect, it } from 'vitest'
import {
  AgentFrontmatterSchema,
  parseDefinition,
  SkillFrontmatterSchema,
  splitFrontmatter
} from './frontmatter.js'

describe('splitFrontmatter', () => {
  it('separates the YAML block from the body', () => {
    const result = splitFrontmatter('---\nname: tdd\n---\n# Heading\nbody text')
    expect(result.data).toEqual({ name: 'tdd' })
    expect(result.body).toBe('# Heading\nbody text')
    expect(result.error).toBeNull()
  })

  it('treats a file with no fences as all body', () => {
    const result = splitFrontmatter('# Just markdown')
    expect(result.data).toBeNull()
    expect(result.body).toBe('# Just markdown')
    expect(result.error).toBeNull()
  })

  it('reports an unterminated block instead of throwing', () => {
    const result = splitFrontmatter('---\nname: broken\nno closing fence')
    expect(result.error).toBe('unterminated frontmatter block')
  })

  it('reports invalid YAML instead of throwing', () => {
    const result = splitFrontmatter('---\nargument-hint: <a> <b>  (x: y)\n---\nbody')
    expect(result.error).toMatch(/not valid YAML/)
    expect(result.raw).toContain('argument-hint')
  })

  it('tolerates a leading byte order mark', () => {
    const result = splitFrontmatter('﻿---\nname: bom\n---\nbody')
    expect(result.data).toEqual({ name: 'bom' })
  })
})

describe('parseDefinition', () => {
  it('accepts argument-hint as a list, which appears in real plugins', () => {
    const result = parseDefinition(
      '---\nname: understand\ndescription: Analyze a codebase\nargument-hint:\n  - path\n  - depth\n---\nbody',
      SkillFrontmatterSchema
    )
    expect(result.issues).toEqual([])
    expect(result.fields.description).toBe('Analyze a codebase')
  })

  it('reads disable-model-invocation as a boolean', () => {
    const result = parseDefinition(
      '---\nname: teach\ndescription: Teach something\ndisable-model-invocation: true\n---\nbody',
      SkillFrontmatterSchema
    )
    expect(result.fields['disable-model-invocation']).toBe(true)
  })

  it('accepts string spellings of the invocation flag', () => {
    const result = parseDefinition(
      '---\nname: x\ndescription: y\ndisable-model-invocation: "yes"\n---\nbody',
      SkillFrontmatterSchema
    )
    expect(result.fields['disable-model-invocation']).toBe(true)
  })

  it('recovers the description even when another field is invalid', () => {
    // A bad field must not hide the description: Claude Code still loads the skill by it.
    const result = parseDefinition(
      '---\nname: seed\ndescription: Seed the dashboard\nmodel: 42\n---\nbody',
      SkillFrontmatterSchema
    )
    expect(result.issues.length).toBeGreaterThan(0)
    expect(result.fields.description).toBe('Seed the dashboard')
  })

  it('flags a definition with no frontmatter at all', () => {
    const result = parseDefinition('# no frontmatter', SkillFrontmatterSchema)
    expect(result.issues).toEqual(['missing YAML frontmatter block'])
  })

  it('parses agent tools given as a list', () => {
    const result = parseDefinition(
      '---\nname: explorer\ndescription: Search\ntools:\n  - Read\n  - Grep\n---\nbody',
      AgentFrontmatterSchema
    )
    expect(result.issues).toEqual([])
    expect(result.fields.tools).toEqual(['Read', 'Grep'])
  })
})

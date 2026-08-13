import { describe, expect, it } from 'vitest'
import { parseDefinition, SkillFrontmatterSchema } from './frontmatter.js'

/**
 * Regression tests for lenient parsing. Claude Code loads skills whose frontmatter a
 * strict YAML parser rejects, so reporting them as unloaded would be a false alarm —
 * the exact failure mode that made a real skill look invisible during development.
 */
describe('lenient frontmatter recovery', () => {
  const invalidYaml = [
    '---',
    'name: reimbursement-seed',
    'description: Reimbursement HR-dashboard seed',
    'argument-hint: <path-to-bill.pdf> <transaction.reference_id>  (Mode: fast)',
    '---',
    '',
    '# Body'
  ].join('\n')

  it('recovers name and description from unparseable YAML', () => {
    const result = parseDefinition(invalidYaml, SkillFrontmatterSchema)
    expect(result.fields.description).toBe('Reimbursement HR-dashboard seed')
    expect(result.fields.name).toBe('reimbursement-seed')
  })

  it('still reports the YAML problem so it can be cleaned up', () => {
    const result = parseDefinition(invalidYaml, SkillFrontmatterSchema)
    expect(result.issues).toHaveLength(1)
    expect(result.issues[0]).toMatch(/not valid YAML/)
  })

  it('keeps the body intact during recovery', () => {
    const result = parseDefinition(invalidYaml, SkillFrontmatterSchema)
    expect(result.body).toContain('# Body')
  })

  it('recovers the invocation flag too, so tiering stays correct', () => {
    const text = [
      '---',
      'name: teach',
      'description: Teach the user something',
      'disable-model-invocation: true',
      'argument-hint: broken: (yaml: here)',
      '---',
      'body'
    ].join('\n')
    const result = parseDefinition(text, SkillFrontmatterSchema)
    expect(result.fields['disable-model-invocation']).toBe(true)
  })

  it('strips surrounding quotes from recovered values', () => {
    const text = [
      '---',
      'name: implement',
      'description: "Implement a piece of work"',
      'bad: {unclosed',
      '---',
      'body'
    ].join('\n')
    const result = parseDefinition(text, SkillFrontmatterSchema)
    expect(result.fields.description).toBe('Implement a piece of work')
  })
})

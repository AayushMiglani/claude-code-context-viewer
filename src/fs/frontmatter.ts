import { parse as parseYaml } from 'yaml'
import { z } from 'zod'

const FENCE = '---'

export type Frontmatter = {
  /** Parsed YAML block, or null when the file has no frontmatter. */
  readonly data: Record<string, unknown> | null
  /** Everything after the closing fence. */
  readonly body: string
  /** The raw text between the fences, kept for lenient recovery. */
  readonly raw: string
  readonly error: string | null
}

/**
 * SKILL.md and agent definitions carry a YAML frontmatter block whose fields decide
 * how the file is loaded — most importantly `description` (what the model sees) and
 * `disable-model-invocation` (whether the model sees it at all).
 */
export const splitFrontmatter = (text: string): Frontmatter => {
  const normalized = text.startsWith('﻿') ? text.slice(1) : text
  const lines = normalized.split(/\r?\n/)

  if (lines[0]?.trim() !== FENCE) {
    return { data: null, body: normalized, raw: '', error: null }
  }

  const closingIndex = lines.findIndex((line, index) => index > 0 && line.trim() === FENCE)
  if (closingIndex === -1) {
    return { data: null, body: normalized, raw: '', error: 'unterminated frontmatter block' }
  }

  const yamlText = lines.slice(1, closingIndex).join('\n')
  const body = lines.slice(closingIndex + 1).join('\n')

  try {
    const parsed = parseYaml(yamlText) as unknown
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { data: null, body, raw: yamlText, error: 'frontmatter is not a YAML mapping' }
    }
    return { data: parsed as Record<string, unknown>, body, raw: yamlText, error: null }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return { data: null, body, raw: yamlText, error: `not valid YAML: ${reason.split('\n')[0]}` }
  }
}

/**
 * Line-based recovery for frontmatter that strict YAML rejects.
 *
 * Claude Code tolerates blocks that a YAML parser refuses — an unquoted
 * `argument-hint: <a> (x: y)` still yields a working skill in practice. Matching that
 * leniency matters: a stricter reading here would report skills as unloaded that the
 * real harness loads happily.
 */
const scanKeyValues = (raw: string): Record<string, unknown> => {
  const entries = raw
    .split(/\r?\n/)
    .map((line) => /^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/.exec(line))
    .flatMap((match) => {
      const key = match?.[1]
      const value = match?.[2]?.trim()
      if (key === undefined || value === undefined || value.length === 0) return []
      const unquoted = value.replace(/^["'](.*)["']$/, '$1')
      return [[key, unquoted] as const]
    })

  return Object.fromEntries(entries)
}

/** Accepts the boolean-ish spellings that show up in hand-written frontmatter. */
const LooseBoolean = z
  .union([z.boolean(), z.string(), z.number()])
  .transform((value) => {
    if (typeof value === 'boolean') return value
    if (typeof value === 'number') return value !== 0
    return ['true', 'yes', '1', 'on'].includes(value.trim().toLowerCase())
  })

/**
 * Frontmatter shapes are deliberately permissive.
 *
 * Claude Code only needs `name`, `description` and the invocation flags; fields like
 * `argument-hint` are free-form and appear in the wild as both strings and arrays.
 * Validating them strictly would report healthy skills as broken, so unknown keys pass
 * through and only the fields that change loading behaviour are typed.
 */
const StringOrList = z.union([z.string(), z.array(z.unknown())])

export const SkillFrontmatterSchema = z
  .object({
    name: z.string().min(1).optional(),
    description: z.string().min(1).optional(),
    'disable-model-invocation': LooseBoolean.optional(),
    'argument-hint': StringOrList.optional(),
    'allowed-tools': StringOrList.optional(),
    model: z.string().optional()
  })
  .passthrough()
export type SkillFrontmatter = z.infer<typeof SkillFrontmatterSchema>

export const AgentFrontmatterSchema = z
  .object({
    name: z.string().min(1).optional(),
    description: z.string().min(1).optional(),
    tools: StringOrList.optional(),
    model: z.string().optional()
  })
  .passthrough()
export type AgentFrontmatter = z.infer<typeof AgentFrontmatterSchema>

export type ParsedDefinition<T> = {
  readonly fields: T
  readonly body: string
  readonly issues: readonly string[]
}

/**
 * Parses a definition file, returning partial fields plus a list of issues rather than
 * throwing: a skill with a broken description still exists on disk and the user needs
 * to be told why Claude Code is ignoring it.
 */
export const parseDefinition = <T extends z.ZodTypeAny>(
  text: string,
  schema: T
): ParsedDefinition<z.infer<T>> => {
  const { data, body, raw, error } = splitFrontmatter(text)

  if (data === null) {
    if (raw.length === 0) {
      return {
        fields: {} as z.infer<T>,
        body,
        issues: error === null ? ['missing YAML frontmatter block'] : [error]
      }
    }

    // Fall back to the lenient line scan so the item stays loadable, and keep the YAML
    // complaint as an issue so the user can still clean it up.
    const recovered = recoverCoreFields(scanKeyValues(raw))
    return {
      fields: recovered as z.infer<T>,
      body,
      issues: error === null ? [] : [error]
    }
  }

  const result = schema.safeParse(data)
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `${issue.path.join('.') || 'frontmatter'}: ${issue.message}`
    )
    // Partial recovery: a bad `argument-hint` must not hide a perfectly good
    // `description`, because Claude Code still loads the skill by that description.
    return { fields: recoverCoreFields(data) as z.infer<T>, body, issues }
  }

  return { fields: result.data, body, issues: [] }
}

/** The only fields that decide whether and how a definition is loaded. */
const recoverCoreFields = (data: Record<string, unknown>): Record<string, unknown> => {
  const name = typeof data['name'] === 'string' ? data['name'] : undefined
  const description = typeof data['description'] === 'string' ? data['description'] : undefined
  const disableFlag = data['disable-model-invocation']

  return {
    ...(name === undefined ? {} : { name }),
    ...(description === undefined ? {} : { description }),
    ...(disableFlag === undefined
      ? {}
      : { 'disable-model-invocation': LooseBoolean.safeParse(disableFlag).data ?? false })
  }
}

import { join } from 'node:path'
import type { ContextItem, Scope, Warning } from '../domain/types.js'
import { estimateTokens, withFraming } from '../analyze/tokens.js'
import { extractQuotedPhrases, tokenize } from '../analyze/tokenize.js'
import { parseDefinition, SkillFrontmatterSchema } from '../fs/frontmatter.js'
import { displayPath, type Layout } from '../fs/paths.js'
import { listSubdirectories, readTextFile } from '../fs/safe-read.js'
import { directoryFootprint } from './footprint.js'

export type SkillSource = {
  readonly dir: string
  readonly scope: Scope
  /** Plugin that owns these skills; skill ids are namespaced `plugin:skill`. */
  readonly plugin: string | null
}

/**
 * A skill costs the model two very different amounts depending on how it is reached:
 *
 *   - `description` is preloaded into the system prompt for every model-invocable skill,
 *     so 60 skills with verbose descriptions is a permanent tax.
 *   - `SKILL.md` plus its `reference/` tree is only read after invocation, which is why
 *     a 2 MB skill can be nearly free until the moment it is used.
 *
 * `disable-model-invocation: true` removes the description from the prompt entirely:
 * the skill still exists, but only a literal `/name` from the user can reach it.
 */
export const collectSkills = async (
  layout: Layout,
  sources: readonly SkillSource[]
): Promise<{ items: readonly ContextItem[]; warnings: readonly Warning[] }> => {
  const perSource = await Promise.all(
    sources.map((source) => collectFromSource(layout, source))
  )

  return {
    items: perSource.flatMap((result) => result.items),
    warnings: perSource.flatMap((result) => result.warnings)
  }
}

const collectFromSource = async (
  layout: Layout,
  source: SkillSource
): Promise<{ items: readonly ContextItem[]; warnings: readonly Warning[] }> => {
  const names = await listSubdirectories(source.dir)

  const collected = await Promise.all(
    names.map((name) => collectOne(layout, source, name))
  )

  return {
    items: collected.map((entry) => entry.item),
    warnings: collected.flatMap((entry) => entry.warnings)
  }
}

const qualifiedId = (source: SkillSource, name: string): string =>
  source.plugin === null ? `skill:${name}` : `skill:${source.plugin}:${name}`

const collectOne = async (
  layout: Layout,
  source: SkillSource,
  name: string
): Promise<{ item: ContextItem; warnings: readonly Warning[] }> => {
  const skillDir = join(source.dir, name)
  const manifestPath = join(skillDir, 'SKILL.md')
  const id = qualifiedId(source, name)
  const base = {
    id,
    label: name,
    kind: 'skill' as const,
    scope: source.scope,
    path: manifestPath,
    ...(source.plugin === null ? {} : { origin: source.plugin })
  }

  const { value: text, reason } = await readTextFile(manifestPath)

  if (text === null) {
    // A directory with no SKILL.md is invisible to Claude Code — it is not a skill.
    const warning: Warning = {
      code: 'skill-missing-manifest',
      message: `${displayPath(skillDir, layout)} has no SKILL.md, so it is not loaded at all`,
      path: skillDir
    }
    return {
      item: {
        ...base,
        tier: 'on-demand',
        detail: reason === null ? 'no SKILL.md' : 'no SKILL.md (empty directory)',
        preloaded: { bytes: 0, tokens: 0 },
        deferred: { bytes: 0, tokens: 0 },
        triggerTerms: [],
        triggerPhrases: [],
        modelInvocable: false,
        warnings: [warning]
      },
      warnings: [warning]
    }
  }

  const { fields, body, issues } = parseDefinition(text, SkillFrontmatterSchema)
  const footprint = await directoryFootprint(skillDir)
  const description = fields.description ?? ''
  const slashOnly = fields['disable-model-invocation'] === true

  // Distinguish "unloadable" from "untidy": a description that survived recovery means
  // Claude Code still loads the skill, so this is a cleanup note, not a breakage.
  const warnings: Warning[] = issues.map((issue) => ({
    code: description.length > 0 ? 'skill-frontmatter-untidy' : 'skill-frontmatter-broken',
    message:
      description.length > 0
        ? `${name}: frontmatter ${issue} — still loaded, but worth fixing`
        : `${name}: frontmatter ${issue} — no description survived, so the model cannot see it`,
    path: manifestPath
  }))

  if (description.length === 0 && issues.length === 0) {
    warnings.push({
      code: 'skill-no-description',
      message: `${name} has no description, so the model has nothing to match against`,
      path: manifestPath
    })
  }

  if (fields.name !== undefined && fields.name !== name) {
    warnings.push({
      code: 'skill-name-mismatch',
      message: `${name} declares name "${fields.name}"; the directory name is what /commands use`,
      path: manifestPath
    })
  }

  // What the system prompt actually carries for this skill: "name: description".
  const metadataText = slashOnly ? '' : `${name}: ${description}`
  const preloadedTokens = metadataText.length === 0 ? 0 : estimateTokens(metadataText)

  // What invoking it would cost: the whole SKILL.md body (references are read lazily
  // on top of that, and are reported separately as the untapped footprint).
  const bodyTokens = withFraming(estimateTokens(body))

  const item: ContextItem = {
    ...base,
    tier: slashOnly ? 'on-demand' : 'metadata',
    detail: describeSkill(description, slashOnly, footprint.fileCount),
    preloaded: {
      bytes: Buffer.byteLength(metadataText, 'utf8'),
      tokens: preloadedTokens
    },
    deferred: {
      bytes: footprint.bytes,
      tokens: bodyTokens
    },
    triggerTerms: tokenize(`${name} ${description}`),
    triggerPhrases: extractQuotedPhrases(description),
    modelInvocable: !slashOnly && description.length > 0,
    warnings
  }

  return { item, warnings }
}

const SUMMARY_LENGTH = 96

const describeSkill = (
  description: string,
  slashOnly: boolean,
  fileCount: number
): string => {
  const summary =
    description.length === 0
      ? '(no description)'
      : description.length > SUMMARY_LENGTH
        ? `${description.slice(0, SUMMARY_LENGTH).trimEnd()}…`
        : description
  const prefix = slashOnly ? 'slash-only · ' : ''
  const files = fileCount > 1 ? ` · ${fileCount} files` : ''
  return `${prefix}${summary}${files}`
}

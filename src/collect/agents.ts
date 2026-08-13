import { join } from 'node:path'
import type { ContextItem, Scope, Warning } from '../domain/types.js'
import { estimateTokens, withFraming } from '../analyze/tokens.js'
import { extractQuotedPhrases, tokenize } from '../analyze/tokenize.js'
import { AgentFrontmatterSchema, parseDefinition } from '../fs/frontmatter.js'
import { displayPath, type Layout } from '../fs/paths.js'
import { listMarkdownFiles, readTextFile } from '../fs/safe-read.js'

export type AgentSource = {
  readonly dir: string
  readonly scope: Scope
  readonly plugin: string | null
}

/**
 * Subagent definitions behave like skills: the name/description/tools line is preloaded
 * so the model knows the agent exists, and the system prompt body is only paid when the
 * agent is actually spawned.
 */
export const collectAgents = async (
  layout: Layout,
  sources: readonly AgentSource[]
): Promise<{ items: readonly ContextItem[]; warnings: readonly Warning[] }> => {
  const perSource = await Promise.all(sources.map((source) => fromSource(layout, source)))

  return {
    items: perSource.flatMap((entry) => entry.items),
    warnings: perSource.flatMap((entry) => entry.warnings)
  }
}

const fromSource = async (
  layout: Layout,
  source: AgentSource
): Promise<{ items: readonly ContextItem[]; warnings: readonly Warning[] }> => {
  const files = await listMarkdownFiles(source.dir)

  const collected = await Promise.all(
    files.map(async (file) => {
      const path = join(source.dir, file)
      const { value } = await readTextFile(path)
      if (value === null) return null

      const name = file.replace(/\.md$/, '')
      const { fields, body, issues } = parseDefinition(value, AgentFrontmatterSchema)
      const description = fields.description ?? ''
      const metadataText = `${name}: ${description}`

      const warnings: Warning[] = issues.map((issue) => ({
        code: 'agent-frontmatter',
        message: `${name}: ${issue}`,
        path
      }))

      if (description.length === 0 && issues.length === 0) {
        warnings.push({
          code: 'agent-no-description',
          message: `agent ${name} has no description, so the model cannot tell when to use it`,
          path
        })
      }

      const item: ContextItem = {
        id: source.plugin === null ? `agent:${name}` : `agent:${source.plugin}:${name}`,
        label: name,
        kind: 'agent',
        tier: 'metadata',
        scope: source.scope,
        ...(source.plugin === null ? {} : { origin: source.plugin }),
        path,
        detail: describe(description, fields.tools),
        preloaded: {
          bytes: Buffer.byteLength(metadataText, 'utf8'),
          tokens: estimateTokens(metadataText)
        },
        deferred: {
          bytes: Buffer.byteLength(value, 'utf8'),
          tokens: withFraming(estimateTokens(body))
        },
        triggerTerms: tokenize(`${name} ${description}`),
        triggerPhrases: extractQuotedPhrases(description),
        modelInvocable: description.length > 0,
        warnings
      }

      return { item, warnings }
    })
  )

  const present = collected.flatMap((entry) => (entry === null ? [] : [entry]))

  return {
    items: present.map((entry) => entry.item),
    warnings: present.flatMap((entry) => entry.warnings)
  }
}

const SUMMARY_LENGTH = 84

const describe = (description: string, tools: unknown): string => {
  const toolList: readonly string[] =
    typeof tools === 'string'
      ? [tools]
      : Array.isArray(tools)
        ? tools.filter((tool): tool is string => typeof tool === 'string')
        : []
  const toolNote = toolList.length === 0 ? '' : ` · tools: ${toolList.join(', ').slice(0, 40)}`
  const summary =
    description.length > SUMMARY_LENGTH
      ? `${description.slice(0, SUMMARY_LENGTH).trimEnd()}…`
      : description || '(no description)'
  return `${summary}${toolNote}`
}

/**
 * Preloaded instructions frequently name agents that were never created (or were
 * deleted), which silently sends the model looking for a subagent type that does not
 * exist. This finds those references so they can be reconciled.
 */
export const referencedAgentNames = (text: string): readonly string[] => {
  const names = new Set<string>()
  const patterns = [
    /\*\*([a-z][a-z0-9-]{2,40})\*\*\s+agent/gi,
    /\bagent[s]?\/([a-z][a-z0-9-]{2,40})\b/gi,
    /\buse\s+the\s+\*\*?([a-z][a-z0-9-]{2,40})\*\*?\s+agent/gi
  ]

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const name = match[1]?.toLowerCase()
      if (name !== undefined) names.add(name)
    }
  }

  return [...names]
}

export const agentTableNames = (text: string): readonly string[] => {
  const names = new Set<string>()
  // Markdown table rows like: `| planner | Implementation planning | ... |`
  for (const match of text.matchAll(/^\|\s*([a-z][a-z0-9-]{2,40})\s*\|/gim)) {
    const name = match[1]?.toLowerCase()
    if (name !== undefined && name !== 'agent' && name !== 'name') names.add(name)
  }
  return [...names]
}

import type { ContextItem, Warning } from '../domain/types.js'
import { agentTableNames, referencedAgentNames } from '../collect/agents.js'
import type { SettingsBundle } from '../collect/settings.js'
import { readTextFile } from '../fs/safe-read.js'
import { displayPath, type Layout } from '../fs/paths.js'

/**
 * Preloaded instructions are asserted as fact to the model on every turn, so a stale
 * claim in them is worse than a stale comment in code: it actively misdirects. These
 * checks compare what the always-loaded text claims against what is really on disk.
 */

/** Model names that no longer reflect the current lineup, and what supersedes them. */
const SUPERSEDED_MODELS: readonly { readonly pattern: RegExp; readonly note: string }[] = [
  { pattern: /\bclaude[- ]3(\.\d)?[- ]?(opus|sonnet|haiku)\b/gi, note: 'Claude 3.x' },
  { pattern: /\b(opus|sonnet)[- ]4(\.\d)?\b/gi, note: 'Opus/Sonnet 4.x' },
  { pattern: /\bhaiku[- ]3(\.\d)?\b/gi, note: 'Haiku 3.x' }
]

const HOOK_CLAIM = /\bhooks?\b[^.\n]{0,60}\b(settings\.json|configured|current hooks)\b/i

export type ConsistencyInput = {
  readonly layout: Layout
  readonly items: readonly ContextItem[]
  readonly settings: SettingsBundle
}

export const checkConsistency = async (input: ConsistencyInput): Promise<readonly Warning[]> => {
  const alwaysLoaded = input.items.filter(
    (item) => item.tier === 'always' && (item.kind === 'rule' || item.kind === 'claude-md')
  )

  const texts = await Promise.all(
    alwaysLoaded.map(async (item) => {
      if (item.path === undefined) return null
      const { value } = await readTextFile(item.path)
      return value === null ? null : { item, text: value }
    })
  )

  const present = texts.filter(
    (entry): entry is { item: ContextItem; text: string } => entry !== null
  )

  return [
    ...checkPhantomAgents(present, input),
    ...checkPhantomHooks(present, input),
    ...checkStaleModels(present, input),
    ...checkOrphanedSkills(input)
  ]
}

const knownAgentNames = (items: readonly ContextItem[]): ReadonlySet<string> =>
  new Set(items.filter((item) => item.kind === 'agent').map((item) => item.label.toLowerCase()))

const checkPhantomAgents = (
  entries: readonly { item: ContextItem; text: string }[],
  input: ConsistencyInput
): readonly Warning[] => {
  const known = knownAgentNames(input.items)

  return entries.flatMap((entry) => {
    const referenced = new Set([
      ...referencedAgentNames(entry.text),
      ...agentTableNames(entry.text)
    ])
    const missing = [...referenced].filter((name) => !known.has(name)).sort()
    if (missing.length === 0) return []

    const label = displayPath(entry.item.path ?? entry.item.label, input.layout)
    return [
      {
        code: 'phantom-agent-reference',
        message: `${label} is always loaded and tells the model to use ${
          missing.length
        } agent(s) that do not exist: ${missing.slice(0, 6).join(', ')}${
          missing.length > 6 ? '…' : ''
        }`,
        path: entry.item.path ?? ''
      }
    ]
  })
}

const checkPhantomHooks = (
  entries: readonly { item: ContextItem; text: string }[],
  input: ConsistencyInput
): readonly Warning[] => {
  if (input.settings.hookCount > 0) return []

  return entries.flatMap((entry) => {
    if (!HOOK_CLAIM.test(entry.text)) return []
    const label = displayPath(entry.item.path ?? entry.item.label, input.layout)
    return [
      {
        code: 'phantom-hooks',
        message: `${label} describes hooks as configured, but no settings file defines any`,
        path: entry.item.path ?? ''
      }
    ]
  })
}

const checkStaleModels = (
  entries: readonly { item: ContextItem; text: string }[],
  input: ConsistencyInput
): readonly Warning[] =>
  entries.flatMap((entry) => {
    const found = SUPERSEDED_MODELS.filter((rule) => rule.pattern.test(entry.text)).map(
      (rule) => rule.note
    )
    // Reset lastIndex: these regexes are module-level and stateful with /g.
    for (const rule of SUPERSEDED_MODELS) rule.pattern.lastIndex = 0
    if (found.length === 0) return []

    const label = displayPath(entry.item.path ?? entry.item.label, input.layout)
    return [
      {
        code: 'stale-model-guidance',
        message: `${label} is always loaded and routes work to superseded models (${found.join(
          ', '
        )})`,
        path: entry.item.path ?? ''
      }
    ]
  })

/**
 * Skills whose descriptions are so short that the model has almost nothing to match on.
 * These occupy prompt space while being effectively unreachable except by slash command.
 */
const MIN_USEFUL_DESCRIPTION_TERMS = 4

const checkOrphanedSkills = (input: ConsistencyInput): readonly Warning[] => {
  const weak = input.items.filter(
    (item) =>
      item.kind === 'skill' &&
      item.tier === 'metadata' &&
      item.modelInvocable &&
      item.triggerTerms.length < MIN_USEFUL_DESCRIPTION_TERMS
  )

  if (weak.length === 0) return []

  return [
    {
      code: 'weak-skill-description',
      message: `${weak.length} skill(s) have descriptions too thin to match reliably: ${weak
        .map((item) => item.label)
        .slice(0, 5)
        .join(', ')}`,
      path: input.layout.userSkillsDir
    }
  ]
}

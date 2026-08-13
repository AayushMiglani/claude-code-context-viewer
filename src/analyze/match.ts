import type { ContextItem, Match, MatchStrength } from '../domain/types.js'
import { normalizeTerm, phraseHaystack, splitWords, tokenize } from './tokenize.js'

/**
 * Heuristic stand-in for the model's own judgement.
 *
 * Claude decides whether to invoke a skill by reading its description; we cannot
 * replicate that offline, so we score lexical evidence instead and label the result
 * honestly as strong/weak rather than yes/no. Explicit `/name` invocations are the one
 * case we can be certain about.
 */

const WEIGHT_NAME_TERM = 3
const WEIGHT_PHRASE_TERM = 2
const WEIGHT_DESCRIPTION_TERM = 1
const WEIGHT_EXACT_PHRASE = 5

/** Controls how fast score saturates toward 1; tuned so one name hit alone stays "weak". */
const SATURATION = 7

const STRONG_THRESHOLD = 0.45
const WEAK_THRESHOLD = 0.2

export type TriggerIndex = {
  readonly itemId: string
  readonly weights: ReadonlyMap<string, number>
  readonly phrases: readonly string[]
  readonly slug: string
  readonly modelInvocable: boolean
  /** Always-loaded items are excluded from matching: they are already in the prompt. */
  readonly matchable: boolean
}

const upsertMax = (weights: Map<string, number>, term: string, weight: number): void => {
  const existing = weights.get(term) ?? 0
  if (weight > existing) weights.set(term, weight)
}

export const buildTriggerIndex = (item: ContextItem): TriggerIndex => {
  const weights = new Map<string, number>()

  for (const word of splitWords(item.label)) {
    upsertMax(weights, normalizeTerm(word), WEIGHT_NAME_TERM)
  }
  for (const phrase of item.triggerPhrases) {
    for (const term of tokenize(phrase)) upsertMax(weights, term, WEIGHT_PHRASE_TERM)
  }
  for (const term of item.triggerTerms) {
    upsertMax(weights, term, WEIGHT_DESCRIPTION_TERM)
  }

  return {
    itemId: item.id,
    weights,
    phrases: item.triggerPhrases,
    slug: item.label.toLowerCase(),
    modelInvocable: item.modelInvocable,
    matchable: item.tier !== 'always'
  }
}

/** Leading `/foo` or `/plugin:foo`, which pins exactly one skill regardless of scoring. */
export const parseSlashCommand = (message: string): string | null => {
  const match = /^\s*\/([a-z0-9][a-z0-9:_-]*)/i.exec(message)
  return match?.[1]?.toLowerCase() ?? null
}

const strengthOf = (score: number): MatchStrength => {
  if (score >= STRONG_THRESHOLD) return 'strong'
  if (score >= WEAK_THRESHOLD) return 'weak'
  return 'none'
}

const scoreIndex = (
  index: TriggerIndex,
  messageTerms: ReadonlySet<string>,
  haystack: string
): { score: number; hits: readonly string[] } => {
  let weight = 0
  const hits: string[] = []

  for (const [term, termWeight] of index.weights) {
    if (messageTerms.has(term)) {
      weight += termWeight
      hits.push(term)
    }
  }

  for (const phrase of index.phrases) {
    const needle = phraseHaystack(phrase)
    if (needle.length >= 3 && haystack.includes(needle)) {
      weight += WEIGHT_EXACT_PHRASE
      hits.push(`"${phrase}"`)
    }
  }

  if (weight === 0) return { score: 0, hits: [] }

  // Saturating curve: keeps scores in 0..1 without penalising verbose descriptions,
  // which a plain coverage ratio would do (long descriptions can never score high).
  const score = weight / (weight + SATURATION)
  const ranked = [...new Set(hits)].sort((a, b) => b.length - a.length)
  return { score, hits: ranked }
}

const matchesSlash = (index: TriggerIndex, slash: string): boolean => {
  if (index.slug === slash) return true
  // `/sentry:sentry-debug-issue` also addresses a skill labelled `sentry-debug-issue`.
  const suffix = slash.includes(':') ? slash.slice(slash.lastIndexOf(':') + 1) : slash
  return index.slug === suffix
}

export const matchMessage = (
  indexes: readonly TriggerIndex[],
  message: string
): readonly Match[] => {
  const trimmed = message.trim()
  if (trimmed.length === 0) return []

  const slash = parseSlashCommand(trimmed)
  const messageTerms = new Set(tokenize(trimmed))
  const haystack = phraseHaystack(trimmed)

  const matches = indexes.flatMap<Match>((index) => {
    if (!index.matchable) return []

    if (slash !== null && matchesSlash(index, slash)) {
      return [{ itemId: index.itemId, score: 1, strength: 'certain', hits: [`/${slash}`], explicit: true }]
    }

    // Anything the model cannot invoke itself is unreachable without a slash command,
    // so lexical similarity is irrelevant for it.
    if (!index.modelInvocable) return []

    const { score, hits } = scoreIndex(index, messageTerms, haystack)
    const strength = strengthOf(score)
    if (strength === 'none') return []

    return [{ itemId: index.itemId, score, strength, hits, explicit: false }]
  })

  return [...matches].sort((a, b) => b.score - a.score || a.itemId.localeCompare(b.itemId))
}

export const matchesById = (matches: readonly Match[]): ReadonlyMap<string, Match> =>
  new Map(matches.map((match) => [match.itemId, match]))

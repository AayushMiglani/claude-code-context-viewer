import type { ContextItem, Cost, LoadTier, Match, Snapshot } from '../domain/types.js'
import { sumCosts } from '../domain/types.js'
import { TIER_ORDER } from '../domain/tiers.js'

export type TierGroup = {
  readonly tier: LoadTier
  readonly items: readonly ContextItem[]
  readonly preloaded: Cost
  readonly deferred: Cost
}

export type Totals = {
  /** What the session costs before the user types a character. */
  readonly preloaded: Cost
  /** What the currently drafted message would add on top. */
  readonly wouldLoad: Cost
  /** Everything on disk that is not in context and not triggered. */
  readonly untapped: Cost
  readonly itemCount: number
}

const byKindThenLabel = (a: ContextItem, b: ContextItem): number =>
  a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label)

export const groupByTier = (snapshot: Snapshot): readonly TierGroup[] =>
  TIER_ORDER.map((tier) => {
    const items = snapshot.items.filter((item) => item.tier === tier).sort(byKindThenLabel)
    return {
      tier,
      items,
      preloaded: sumCosts(items.map((item) => item.preloaded)),
      deferred: sumCosts(items.map((item) => item.deferred))
    }
  })

export const computeTotals = (
  snapshot: Snapshot,
  matches: ReadonlyMap<string, Match>
): Totals => {
  const preloaded = sumCosts(snapshot.items.map((item) => item.preloaded))

  const triggered = snapshot.items.filter((item) => matches.has(item.id))
  const wouldLoad = sumCosts(triggered.map((item) => item.deferred))

  const untapped = sumCosts(
    snapshot.items.filter((item) => !matches.has(item.id)).map((item) => item.deferred)
  )

  return { preloaded, wouldLoad, untapped, itemCount: snapshot.items.length }
}

/** Items sorted so the strongest trigger matches float to the top of their group. */
export const sortWithMatches = (
  items: readonly ContextItem[],
  matches: ReadonlyMap<string, Match>
): readonly ContextItem[] =>
  [...items].sort((a, b) => {
    const scoreA = matches.get(a.id)?.score ?? 0
    const scoreB = matches.get(b.id)?.score ?? 0
    if (scoreA !== scoreB) return scoreB - scoreA
    return byKindThenLabel(a, b)
  })

export const countByKind = (items: readonly ContextItem[]): ReadonlyMap<string, number> => {
  const counts = new Map<string, number>()
  for (const item of items) {
    counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1)
  }
  return counts
}

import { buildTriggerIndex, matchMessage, matchesById } from './analyze/match.js'
import { formatTokens } from './analyze/tokens.js'
import { computeTotals, groupByTier } from './analyze/summarize.js'
import { TIER_PRESENTATION } from './domain/tiers.js'
import type { Snapshot } from './domain/types.js'

/**
 * Non-interactive output for `--simulate`, so the same analysis can be piped, diffed in
 * CI, or dropped into a PR comment without a TTY.
 */
export const renderTextReport = (snapshot: Snapshot, message: string): string => {
  const indexes = snapshot.items.map(buildTriggerIndex)
  const matches = matchMessage(indexes, message)
  const matchMap = matchesById(matches)
  const totals = computeTotals(snapshot, matchMap)
  const byId = new Map(snapshot.items.map((item) => [item.id, item]))

  const lines: string[] = []

  lines.push(`cwd: ${snapshot.cwd}`)
  if (snapshot.version !== null) lines.push(`claude code: ${snapshot.version}`)
  lines.push(
    `always preloaded: ${formatTokens(totals.preloaded.tokens)} tok across ${
      totals.itemCount
    } items`
  )

  for (const group of groupByTier(snapshot)) {
    lines.push('')
    lines.push(
      `${TIER_PRESENTATION[group.tier].title}  (${group.items.length} items, ${formatTokens(
        group.preloaded.tokens
      )} tok in prompt, ${formatTokens(group.deferred.tokens)} tok deferred)`
    )
    lines.push(`  ${TIER_PRESENTATION[group.tier].subtitle}`)
  }

  if (message.trim().length > 0) {
    lines.push('')
    lines.push(`message: ${JSON.stringify(message)}`)
    lines.push(
      `would additionally load: ${matches.length} item(s), +${formatTokens(
        totals.wouldLoad.tokens
      )} tok`
    )
    for (const match of matches) {
      const item = byId.get(match.itemId)
      if (item === undefined) continue
      lines.push(
        `  ${match.strength.padEnd(8)} ${item.label.padEnd(28)} +${formatTokens(
          item.deferred.tokens
        ).padStart(6)} tok   ${match.hits.slice(0, 5).join(', ')}`
      )
    }
    if (matches.length === 0) {
      lines.push('  (nothing above the matching threshold)')
    }
  }

  if (snapshot.warnings.length > 0) {
    lines.push('')
    lines.push(`inconsistencies (${snapshot.warnings.length}):`)
    for (const warning of snapshot.warnings) {
      lines.push(`  • [${warning.code}] ${warning.message}`)
    }
  }

  lines.push('')
  lines.push('NOT COUNTED ABOVE — real context with no file on disk to measure:')
  for (const entry of snapshot.unmeasured) {
    lines.push(`  • ${entry.label}: ${entry.why}`)
  }

  return `${lines.join('\n')}\n`
}

export const renderJsonReport = (snapshot: Snapshot, message: string): string => {
  const indexes = snapshot.items.map(buildTriggerIndex)
  const matches = matchMessage(indexes, message)
  const matchMap = matchesById(matches)

  return `${JSON.stringify(
    {
      cwd: snapshot.cwd,
      claudeHome: snapshot.claudeHome,
      totals: computeTotals(snapshot, matchMap),
      tiers: groupByTier(snapshot).map((group) => ({
        tier: group.tier,
        itemCount: group.items.length,
        preloaded: group.preloaded,
        deferred: group.deferred
      })),
      items: snapshot.items,
      matches,
      warnings: snapshot.warnings
    },
    null,
    2
  )}\n`
}

import type { ContextItem, LoadTier, Match, Snapshot } from '../domain/types.js'
import { groupByTier, sortWithMatches, type TierGroup } from '../analyze/summarize.js'

export type Row =
  | { readonly type: 'section'; readonly tier: LoadTier; readonly group: TierGroup; readonly triggered: number }
  | { readonly type: 'item'; readonly tier: LoadTier; readonly item: ContextItem }

export type RowsOptions = {
  readonly collapsed: ReadonlySet<LoadTier>
  readonly matches: ReadonlyMap<string, Match>
  /** Hide everything the current message would not pull in. */
  readonly onlyTriggered: boolean
  readonly filter: string
}

/**
 * Flattens the tier tree into a single addressable list. Keeping this pure makes the
 * selection/scroll maths in App trivial and keeps the row model testable.
 */
export const buildRows = (snapshot: Snapshot, options: RowsOptions): readonly Row[] =>
  groupByTier(snapshot).flatMap((group): readonly Row[] => {
    const visible = sortWithMatches(group.items, options.matches).filter((item) =>
      isVisible(item, options)
    )

    const triggered = group.items.filter((item) => options.matches.has(item.id)).length

    // A tier with nothing to show is still worth a header: "0 on-demand" is information.
    const header: Row = { type: 'section', tier: group.tier, group, triggered }
    if (options.collapsed.has(group.tier)) return [header]

    return [header, ...visible.map((item): Row => ({ type: 'item', tier: group.tier, item }))]
  })

const isVisible = (item: ContextItem, options: RowsOptions): boolean => {
  if (options.onlyTriggered && !options.matches.has(item.id)) return false
  if (options.filter.length === 0) return true
  const needle = options.filter.toLowerCase()
  return (
    item.label.toLowerCase().includes(needle) ||
    item.kind.includes(needle) ||
    (item.detail ?? '').toLowerCase().includes(needle)
  )
}

/** Keeps the selected row inside a window of `height` rows. */
export const windowFor = (
  total: number,
  selected: number,
  height: number
): { readonly start: number; readonly end: number } => {
  if (total <= height) return { start: 0, end: total }
  const half = Math.floor(height / 2)
  const start = Math.min(Math.max(0, selected - half), total - height)
  return { start, end: start + height }
}

export const clampSelection = (index: number, total: number): number => {
  if (total === 0) return 0
  if (index < 0) return 0
  if (index >= total) return total - 1
  return index
}

import { Box, Text } from 'ink'
import type { ContextItem, Match } from '../domain/types.js'
import { formatBytes, formatTokens } from '../analyze/tokens.js'
import { KIND_LABEL, MATCH_BADGE, MATCH_COLOR, SCOPE_COLOR } from './theme.js'

type Props = {
  readonly item: ContextItem
  readonly match: Match | undefined
  readonly selected: boolean
  readonly width: number
}

const LABEL_WIDTH = 26
const COST_WIDTH = 9

/**
 * One line per context item. The two cost columns are deliberately separate: `now` is
 * what this item already costs, `+load` is what it would cost if the drafted message
 * pulled it in. Conflating them is the confusion this tool exists to remove.
 */
export const ItemRow = ({ item, match, selected, width }: Props): React.ReactElement => {
  const strength = match?.strength ?? 'none'
  const hasWarning = item.warnings.length > 0

  const nowTokens = item.preloaded.tokens
  const loadTokens = item.deferred.tokens
  const showLoad = match !== undefined && loadTokens > 0

  const detailWidth = Math.max(12, width - LABEL_WIDTH - COST_WIDTH * 2 - 14)

  return (
    <Box>
      <Text color={selected ? 'black' : undefined} backgroundColor={selected ? 'cyan' : undefined}>
        {selected ? '▸' : ' '}
      </Text>
      <Text color={MATCH_COLOR[strength]}>{MATCH_BADGE[strength]}</Text>
      <Text> </Text>
      <Text color={SCOPE_COLOR[item.scope] ?? 'gray'} dimColor>
        {KIND_LABEL[item.kind].padEnd(6)}
      </Text>
      <Text bold={strength !== 'none'} color={hasWarning ? 'yellow' : undefined}>
        {truncate(item.label, LABEL_WIDTH).padEnd(LABEL_WIDTH)}
      </Text>
      <Text color="gray">{nowLabel(item, nowTokens).padStart(6)}</Text>
      <Text color={showLoad ? 'green' : 'gray'} dimColor={!showLoad}>
        {(showLoad ? `+${formatTokens(loadTokens)}` : '·').padStart(COST_WIDTH)}
      </Text>
      <Text> </Text>
      <Text dimColor>{truncate(detailFor(item, match), detailWidth)}</Text>
      {hasWarning ? <Text color="yellow"> ⚠</Text> : null}
    </Box>
  )
}

/**
 * An MCP server's real prompt cost is its live tool schemas, which cannot be read from
 * disk. Showing "?" is honest; showing a number derived from the server's name is not.
 */
const nowLabel = (item: ContextItem, tokens: number): string =>
  item.kind === 'mcp-server' ? '?' : formatTokens(tokens)

const detailFor = (item: ContextItem, match: Match | undefined): string => {
  if (match !== undefined && match.hits.length > 0) {
    return `matched: ${match.hits.slice(0, 5).join(', ')}`
  }
  if (item.deferred.bytes > 0 && item.preloaded.tokens === 0) {
    return `${formatBytes(item.deferred.bytes)} on disk · ${item.detail ?? ''}`
  }
  return item.detail ?? ''
}

const truncate = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, Math.max(1, max - 1))}…`

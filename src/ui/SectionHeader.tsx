import { Box, Text } from 'ink'
import { formatTokens } from '../analyze/tokens.js'
import { TIER_PRESENTATION } from '../domain/tiers.js'
import type { LoadTier } from '../domain/types.js'
import type { TierGroup } from '../analyze/summarize.js'
import { TIER_COLOR } from './theme.js'

type Props = {
  readonly tier: LoadTier
  readonly group: TierGroup
  readonly triggered: number
  readonly collapsed: boolean
  readonly selected: boolean
  readonly showSubtitle: boolean
}

export const SectionHeader = ({
  tier,
  group,
  triggered,
  collapsed,
  selected,
  showSubtitle
}: Props): React.ReactElement => {
  const presentation = TIER_PRESENTATION[tier]

  return (
    <Box flexDirection="column" marginTop={1}>
      <Box>
        <Text color={selected ? 'cyan' : undefined}>{selected ? '▸' : ' '}</Text>
        <Text color={TIER_COLOR[tier]}>{collapsed ? '▶ ' : '▼ '}</Text>
        <Text bold color={TIER_COLOR[tier]}>
          {presentation.title}
        </Text>
        <Text dimColor> · {group.items.length} items · </Text>
        <Text bold>{formatTokens(group.preloaded.tokens)}</Text>
        <Text dimColor> tok in prompt</Text>
        {group.deferred.tokens > 0 ? (
          <Text dimColor> · {formatTokens(group.deferred.tokens)} deferred</Text>
        ) : null}
        {triggered > 0 ? <Text color="green"> · {triggered} triggered</Text> : null}
      </Box>
      {showSubtitle ? (
        <Box>
          <Text dimColor>{'    '}{presentation.subtitle}</Text>
        </Box>
      ) : null}
    </Box>
  )
}

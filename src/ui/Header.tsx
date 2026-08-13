import { Box, Text } from 'ink'
import { formatTokens } from '../analyze/tokens.js'
import type { Totals } from '../analyze/summarize.js'
import { displayPath, type Layout } from '../fs/paths.js'

type Props = {
  readonly layout: Layout
  readonly totals: Totals
  readonly itemCount: number
  readonly warningCount: number
}

export const Header = ({ layout, totals, itemCount, warningCount }: Props): React.ReactElement => (
  <Box flexDirection="column">
    <Box>
      <Text bold color="cyanBright">
        claude context
      </Text>
      <Text dimColor> · {displayPath(layout.cwd, layout)}</Text>
    </Box>
    <Box>
      <Text color="red">■ </Text>
      <Text dimColor>in prompt now </Text>
      <Text bold>{formatTokens(totals.preloaded.tokens)}</Text>
      <Text dimColor> tok</Text>
      <Text dimColor> │ </Text>
      <Text color="green">would load </Text>
      <Text bold color={totals.wouldLoad.tokens > 0 ? 'greenBright' : undefined}>
        +{formatTokens(totals.wouldLoad.tokens)}
      </Text>
      <Text dimColor> │ untapped </Text>
      <Text>{formatTokens(totals.untapped.tokens)}</Text>
      <Text dimColor> │ {itemCount} items</Text>
      {warningCount > 0 ? <Text color="yellow"> │ {warningCount} ⚠</Text> : null}
    </Box>
  </Box>
)

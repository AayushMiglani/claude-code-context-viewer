import { Box, Text } from 'ink'
import type { Match } from '../domain/types.js'
import { formatTokens } from '../analyze/tokens.js'

type Props = {
  readonly value: string
  readonly matches: readonly Match[]
  readonly wouldLoadTokens: number
  readonly mode: 'message' | 'filter'
}

/**
 * Stands in for the Claude Code composer. What the user types here is treated exactly
 * as a pending first message: it never runs, it only reveals what it would pull in.
 */
export const PromptInput = ({
  value,
  matches,
  wouldLoadTokens,
  mode
}: Props): React.ReactElement => {
  const explicit = matches.find((match) => match.explicit)

  return (
    <Box flexDirection="column">
      <Box borderStyle="round" borderColor={mode === 'filter' ? 'yellow' : 'cyan'} paddingX={1}>
        <Text color={mode === 'filter' ? 'yellow' : 'cyan'} bold>
          {mode === 'filter' ? 'filter' : 'draft'}
        </Text>
        <Text dimColor> › </Text>
        <Text>{value}</Text>
        <Text color="cyan">█</Text>
      </Box>
      <Box>
        {value.trim().length === 0 ? (
          <Text dimColor>
            type a message to see what it would pull into context — nothing is sent
          </Text>
        ) : (
          <>
            <Text dimColor>would load </Text>
            <Text bold color="greenBright">
              {matches.length}
            </Text>
            <Text dimColor> item(s), </Text>
            <Text bold color="greenBright">
              +{formatTokens(wouldLoadTokens)}
            </Text>
            <Text dimColor> tok</Text>
            {explicit !== undefined ? (
              <Text color="greenBright"> · explicit {explicit.hits[0]}</Text>
            ) : (
              <Text dimColor> · heuristic estimate, not the model's actual choice</Text>
            )}
          </>
        )}
      </Box>
    </Box>
  )
}

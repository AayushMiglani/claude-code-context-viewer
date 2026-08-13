import { Box, Text } from 'ink'
import type { Warning } from '../domain/types.js'

type Props = {
  readonly warnings: readonly Warning[]
  readonly limit: number
  readonly width: number
}

export const WarningPanel = ({ warnings, limit, width }: Props): React.ReactElement | null => {
  if (warnings.length === 0) return null

  const shown = warnings.slice(0, limit)
  const hidden = warnings.length - shown.length

  return (
    <Box flexDirection="column" marginTop={1}>
      <Box>
        <Text bold color="yellow">
          ⚠ CONTEXT INCONSISTENCIES
        </Text>
        <Text dimColor> · always-loaded text that does not match what is on disk</Text>
      </Box>
      {shown.map((warning) => (
        <Box key={`${warning.code}:${warning.message}`}>
          <Text color="yellow">{'  • '}</Text>
          <Text wrap="truncate-end">{clamp(warning.message, width - 6)}</Text>
        </Box>
      ))}
      {hidden > 0 ? (
        <Box>
          <Text dimColor>{`    …and ${hidden} more`}</Text>
        </Box>
      ) : null}
    </Box>
  )
}

const clamp = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, Math.max(1, max - 1))}…`

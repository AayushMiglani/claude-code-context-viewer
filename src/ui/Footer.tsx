import { Box, Text } from 'ink'

type Props = {
  readonly onlyTriggered: boolean
  readonly showWarnings: boolean
  readonly mode: 'message' | 'filter'
}

const Key = ({ keys, label }: { keys: string; label: string }): React.ReactElement => (
  <>
    <Text color="cyan">{keys}</Text>
    <Text dimColor> {label}  </Text>
  </>
)

export const Footer = ({ onlyTriggered, showWarnings, mode }: Props): React.ReactElement => (
  <Box>
    <Key keys="↑↓" label="move" />
    <Key keys="tab" label="fold" />
    <Key keys="^t" label={onlyTriggered ? 'show all' : 'only triggered'} />
    <Key keys="^w" label={showWarnings ? 'hide warnings' : 'warnings'} />
    <Key keys="^f" label={mode === 'filter' ? 'draft mode' : 'filter mode'} />
    <Key keys="^r" label="rescan" />
    <Key keys="^c" label="quit" />
  </Box>
)

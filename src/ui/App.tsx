import { useMemo, useState } from 'react'
import { Box, Text, useApp, useInput } from 'ink'
import type { Layout } from '../fs/paths.js'
import type { LoadTier } from '../domain/types.js'
import { buildTriggerIndex, matchMessage, matchesById } from '../analyze/match.js'
import { computeTotals } from '../analyze/summarize.js'
import { buildRows, clampSelection, windowFor } from './rows.js'
import { Footer } from './Footer.js'
import { Header } from './Header.js'
import { ItemRow } from './ItemRow.js'
import { PromptInput } from './PromptInput.js'
import { SectionHeader } from './SectionHeader.js'
import { WarningPanel } from './WarningPanel.js'
import { useSnapshot } from './use-snapshot.js'
import { useTerminalSize } from './use-terminal-size.js'

type Props = {
  readonly layout: Layout
}

/** Rows consumed by header, prompt, footer and padding, so the list gets the remainder. */
const CHROME_ROWS = 12
const WARNING_LIMIT = 6

export const App = ({ layout }: Props): React.ReactElement => {
  const { exit } = useApp()
  const size = useTerminalSize()
  const { snapshot, error, loading, reload } = useSnapshot(layout)

  const [draft, setDraft] = useState('')
  const [filter, setFilter] = useState('')
  const [mode, setMode] = useState<'message' | 'filter'>('message')
  const [selected, setSelected] = useState(0)
  const [collapsed, setCollapsed] = useState<ReadonlySet<LoadTier>>(new Set())
  const [onlyTriggered, setOnlyTriggered] = useState(false)
  const [showWarnings, setShowWarnings] = useState(true)

  const indexes = useMemo(
    () => (snapshot === null ? [] : snapshot.items.map(buildTriggerIndex)),
    [snapshot]
  )

  const matches = useMemo(() => matchMessage(indexes, draft), [indexes, draft])
  const matchMap = useMemo(() => matchesById(matches), [matches])

  const rows = useMemo(
    () =>
      snapshot === null
        ? []
        : buildRows(snapshot, { collapsed, matches: matchMap, onlyTriggered, filter }),
    [snapshot, collapsed, matchMap, onlyTriggered, filter]
  )

  const totals = useMemo(
    () =>
      snapshot === null
        ? { preloaded: { bytes: 0, tokens: 0 }, wouldLoad: { bytes: 0, tokens: 0 }, untapped: { bytes: 0, tokens: 0 }, itemCount: 0 }
        : computeTotals(snapshot, matchMap),
    [snapshot, matchMap]
  )

  const toggleCollapsed = (tier: LoadTier): void => {
    setCollapsed((current) => {
      const next = new Set(current)
      if (next.has(tier)) next.delete(tier)
      else next.add(tier)
      return next
    })
  }

  useInput((input, key) => {
    if (key.ctrl && input === 'c') {
      exit()
      return
    }
    if (key.escape) {
      exit()
      return
    }
    if (key.ctrl && input === 'r') {
      reload()
      return
    }
    if (key.ctrl && input === 't') {
      setOnlyTriggered((current) => !current)
      return
    }
    if (key.ctrl && input === 'w') {
      setShowWarnings((current) => !current)
      return
    }
    if (key.ctrl && input === 'f') {
      setMode((current) => (current === 'filter' ? 'message' : 'filter'))
      return
    }
    if (key.ctrl && input === 'u') {
      if (mode === 'filter') setFilter('')
      else setDraft('')
      return
    }
    if (key.upArrow) {
      setSelected((current) => clampSelection(current - 1, rows.length))
      return
    }
    if (key.downArrow) {
      setSelected((current) => clampSelection(current + 1, rows.length))
      return
    }
    if (key.tab) {
      const row = rows[clampSelection(selected, rows.length)]
      if (row !== undefined) toggleCollapsed(row.tier)
      return
    }
    if (key.delete || key.backspace) {
      if (mode === 'filter') setFilter((current) => current.slice(0, -1))
      else setDraft((current) => current.slice(0, -1))
      return
    }
    if (key.return) return
    // Ignore control sequences; everything else is literal text for the active box.
    if (key.ctrl || key.meta || input.length === 0) return

    if (mode === 'filter') setFilter((current) => current + input)
    else setDraft((current) => current + input)
  })

  if (error !== null) {
    return (
      <Box flexDirection="column">
        <Text color="red">{error}</Text>
        <Text dimColor>Press ctrl+r to retry or ctrl+c to quit.</Text>
      </Box>
    )
  }

  if (snapshot === null) {
    return (
      <Box>
        <Text color="cyan">Scanning context sources…</Text>
      </Box>
    )
  }

  const cursor = clampSelection(selected, rows.length)
  const listHeight = Math.max(
    6,
    size.rows - CHROME_ROWS - (showWarnings && snapshot.warnings.length > 0 ? WARNING_LIMIT + 3 : 0)
  )
  const { start, end } = windowFor(rows.length, cursor, listHeight)
  const visible = rows.slice(start, end)

  return (
    <Box flexDirection="column" width={size.columns}>
      <Header
        layout={layout}
        totals={totals}
        itemCount={snapshot.items.length}
        warningCount={snapshot.warnings.length}
      />

      <Box flexDirection="column">
        {visible.map((row, offset) => {
          const isSelected = start + offset === cursor
          if (row.type === 'section') {
            return (
              <SectionHeader
                key={`section:${row.tier}`}
                tier={row.tier}
                group={row.group}
                triggered={row.triggered}
                collapsed={collapsed.has(row.tier)}
                selected={isSelected}
                showSubtitle={!collapsed.has(row.tier)}
              />
            )
          }
          return (
            <ItemRow
              key={row.item.id}
              item={row.item}
              match={matchMap.get(row.item.id)}
              selected={isSelected}
              width={size.columns}
            />
          )
        })}
        {rows.length > end ? (
          <Text dimColor>{`  … ${rows.length - end} more rows below`}</Text>
        ) : null}
      </Box>

      {showWarnings ? (
        <WarningPanel warnings={snapshot.warnings} limit={WARNING_LIMIT} width={size.columns} />
      ) : null}

      <Box marginTop={1}>
        <Text dimColor>
          not counted: {snapshot.unmeasured.map((entry) => entry.label).join(' · ')}
        </Text>
      </Box>

      <Box marginTop={1} flexDirection="column">
        <PromptInput
          value={mode === 'filter' ? filter : draft}
          matches={matches}
          wouldLoadTokens={totals.wouldLoad.tokens}
          mode={mode}
        />
        <Footer onlyTriggered={onlyTriggered} showWarnings={showWarnings} mode={mode} />
        {loading ? <Text color="cyan">rescanning…</Text> : null}
      </Box>
    </Box>
  )
}

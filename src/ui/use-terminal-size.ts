import { useEffect, useState } from 'react'
import { useStdout } from 'ink'

export type TerminalSize = {
  readonly columns: number
  readonly rows: number
}

const FALLBACK: TerminalSize = { columns: 100, rows: 40 }

/** Tracks terminal size so the item window can be sized to the real viewport. */
export const useTerminalSize = (): TerminalSize => {
  const { stdout } = useStdout()
  const read = (): TerminalSize => ({
    columns: stdout?.columns ?? FALLBACK.columns,
    rows: stdout?.rows ?? FALLBACK.rows
  })

  const [size, setSize] = useState<TerminalSize>(read)

  useEffect(() => {
    if (stdout === undefined) return
    const onResize = (): void => setSize(read)
    stdout.on('resize', onResize)
    return () => {
      stdout.off('resize', onResize)
    }
  }, [stdout])

  return size
}

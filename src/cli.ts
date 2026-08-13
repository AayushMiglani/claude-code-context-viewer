import { buildLayout, type Layout } from './fs/paths.js'

export type CliOptions = {
  readonly layout: Layout
  readonly json: boolean
  /** Non-interactive one-shot evaluation of a message. */
  readonly simulate: string | null
  readonly help: boolean
}

export const USAGE = `
claude context viewer — see what Claude Code loads, and when

  ccx                        live TUI; type a draft message to see what it pulls in
  ccx --cwd <path>           inspect a different project directory
  ccx --simulate "<msg>"     print what that message would load, then exit
  ccx --json                 machine-readable snapshot (pairs with --simulate)

Tiers
  ALWAYS PRELOADED    in the system prompt every turn (rules, CLAUDE.md, MCP instructions)
  METADATA PRELOADED  name + description only; body loads on invocation
  ON DEMAND ONLY      unreachable unless you type /name or a hook fires

Token counts are estimates: Claude's tokenizer is not public, and MCP tool schemas are
produced by the live server rather than by any file on disk.
`.trimStart()

const takeValue = (argv: readonly string[], index: number): string | null =>
  argv[index + 1] ?? null

export const parseArgs = (argv: readonly string[]): CliOptions => {
  const flags = new Map<string, string | boolean>()

  argv.forEach((arg, index) => {
    if (!arg.startsWith('--')) return
    const name = arg.slice(2)
    if (name === 'cwd' || name === 'simulate' || name === 'claude-home') {
      const value = takeValue(argv, index)
      if (value !== null && !value.startsWith('--')) flags.set(name, value)
      return
    }
    flags.set(name, true)
  })

  const cwd = flags.get('cwd')
  const claudeHome = flags.get('claude-home')
  const simulate = flags.get('simulate')

  return {
    layout: buildLayout({
      ...(typeof cwd === 'string' ? { cwd } : {}),
      ...(typeof claudeHome === 'string' ? { claudeHome } : {})
    }),
    json: flags.get('json') === true,
    simulate: typeof simulate === 'string' ? simulate : null,
    help: flags.get('help') === true || flags.get('h') === true
  }
}

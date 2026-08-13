import { homedir } from 'node:os'
import { dirname, join, parse, resolve, sep } from 'node:path'

/**
 * Every location Claude Code reads context from, derived once and passed down.
 * Overridable so tests can point the whole collector at a fixture tree.
 */
export type Layout = {
  readonly home: string
  readonly cwd: string
  readonly claudeHome: string
  readonly userSettings: string
  readonly userConfig: string
  readonly rulesDir: string
  readonly userSkillsDir: string
  readonly userAgentsDir: string
  readonly pluginsDir: string
  readonly installedPlugins: string
  readonly projectClaudeDir: string
  readonly projectSettings: string
  readonly projectLocalSettings: string
  readonly projectSkillsDir: string
  readonly projectAgentsDir: string
  readonly projectMcpConfig: string
}

export type LayoutOverrides = {
  readonly home?: string
  readonly cwd?: string
  readonly claudeHome?: string
}

export const buildLayout = (overrides: LayoutOverrides = {}): Layout => {
  const home = overrides.home ?? homedir()
  const cwd = resolve(overrides.cwd ?? process.cwd())
  const claudeHome = overrides.claudeHome ?? join(home, '.claude')
  const projectClaudeDir = join(cwd, '.claude')

  return {
    home,
    cwd,
    claudeHome,
    userSettings: join(claudeHome, 'settings.json'),
    userConfig: join(home, '.claude.json'),
    rulesDir: join(claudeHome, 'rules'),
    userSkillsDir: join(claudeHome, 'skills'),
    userAgentsDir: join(claudeHome, 'agents'),
    pluginsDir: join(claudeHome, 'plugins'),
    installedPlugins: join(claudeHome, 'plugins', 'installed_plugins.json'),
    projectClaudeDir,
    projectSettings: join(projectClaudeDir, 'settings.json'),
    projectLocalSettings: join(projectClaudeDir, 'settings.local.json'),
    projectSkillsDir: join(projectClaudeDir, 'skills'),
    projectAgentsDir: join(projectClaudeDir, 'agents'),
    projectMcpConfig: join(cwd, '.mcp.json')
  }
}

/** Memory lives under a slug of the project path: `/Users/x/y` -> `-Users-x-y`. */
export const projectSlug = (cwd: string): string => cwd.split(sep).join('-')

export const memoryDir = (layout: Layout): string =>
  join(layout.claudeHome, 'projects', projectSlug(layout.cwd), 'memory')

/**
 * Directories from the filesystem root down to `cwd`, which is the order Claude Code
 * walks when collecting CLAUDE.md files (ancestors first, nearest last and strongest).
 */
export const ancestorDirectories = (cwd: string): readonly string[] => {
  const root = parse(cwd).root
  const chain: string[] = []
  let current = resolve(cwd)

  while (true) {
    chain.push(current)
    if (current === root) break
    const parent = dirname(current)
    if (parent === current) break
    current = parent
  }

  return chain.reverse()
}

export const displayPath = (path: string, layout: Layout): string => {
  if (path.startsWith(layout.claudeHome)) return `~/.claude${path.slice(layout.claudeHome.length)}`
  if (path.startsWith(layout.cwd)) {
    const relative = path.slice(layout.cwd.length)
    return relative.length === 0 ? '.' : `.${relative}`
  }
  if (path.startsWith(layout.home)) return `~${path.slice(layout.home.length)}`
  return path
}

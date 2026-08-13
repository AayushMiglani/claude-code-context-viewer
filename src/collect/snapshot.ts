import { resolve } from 'node:path'
import { checkConsistency } from '../analyze/consistency.js'
import type { Snapshot, Warning } from '../domain/types.js'
import { memoryDir, type Layout } from '../fs/paths.js'
import { collectAgents, type AgentSource } from './agents.js'
import { collectClaudeMd } from './claude-md.js'
import { collectMcp } from './mcp.js'
import { collectMemory } from './memory.js'
import { collectPlugins } from './plugins.js'
import { collectRules } from './rules.js'
import { collectSettings } from './settings.js'
import { collectSkills, type SkillSource } from './skills.js'
import { detectClaudeVersion, UNMEASURABLE } from './unmeasured.js'

/**
 * Builds the full picture in dependency order: settings decide which plugins are live,
 * live plugins contribute skill/agent/MCP sources, and consistency checks run last
 * because they compare always-loaded claims against everything else that was found.
 */
/**
 * Running from the home directory makes the "project" `.claude/skills` path identical to
 * the user one; without this, every skill is collected and counted twice.
 */
const dedupeByDir = <T extends { readonly dir: string }>(sources: readonly T[]): readonly T[] => {
  const seen = new Set<string>()
  return sources.filter((source) => {
    const key = resolve(source.dir)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

const dedupeWarnings = (warnings: readonly Warning[]): readonly Warning[] => {
  const seen = new Set<string>()
  return warnings.filter((warning) => {
    const key = `${warning.code}:${warning.message}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export const buildSnapshot = async (layout: Layout): Promise<Snapshot> => {
  const settings = await collectSettings(layout)
  const plugins = await collectPlugins(layout, settings)

  const skillSources = dedupeByDir<SkillSource>([
    { dir: layout.userSkillsDir, scope: 'user', plugin: null },
    { dir: layout.projectSkillsDir, scope: 'project', plugin: null },
    ...plugins.active.map((plugin) => ({
      dir: plugin.skillsDir,
      scope: 'plugin' as const,
      plugin: plugin.name
    }))
  ])

  const agentSources = dedupeByDir<AgentSource>([
    { dir: layout.userAgentsDir, scope: 'user', plugin: null },
    { dir: layout.projectAgentsDir, scope: 'project', plugin: null },
    ...plugins.active.map((plugin) => ({
      dir: plugin.agentsDir,
      scope: 'plugin' as const,
      plugin: plugin.name
    }))
  ])

  const [rules, claudeMd, skills, agents, mcp, memory] = await Promise.all([
    collectRules(layout),
    collectClaudeMd(layout),
    collectSkills(layout, skillSources),
    collectAgents(layout, agentSources),
    collectMcp(layout, plugins.active),
    collectMemory(layout)
  ])

  const items = [
    ...rules,
    ...claudeMd.items,
    ...memory,
    ...skills.items,
    ...agents.items,
    ...mcp.items,
    ...plugins.items,
    ...settings.items
  ]

  const consistency = await checkConsistency({ layout, items, settings })

  return {
    cwd: layout.cwd,
    claudeHome: layout.claudeHome,
    version: await detectClaudeVersion(layout.home),
    unmeasured: UNMEASURABLE,
    items,
    warnings: dedupeWarnings([
      ...consistency,
      ...claudeMd.warnings,
      ...skills.warnings,
      ...agents.warnings,
      ...mcp.warnings,
      ...plugins.warnings,
      ...settings.warnings
    ]),
    scanned: [
      layout.rulesDir,
      layout.userSkillsDir,
      layout.userAgentsDir,
      layout.projectSkillsDir,
      layout.projectAgentsDir,
      layout.projectMcpConfig,
      memoryDir(layout),
      ...skillSources.map((source) => source.dir)
    ]
  }
}

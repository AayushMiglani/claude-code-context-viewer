import { z } from 'zod'
import type { ContextItem, Scope, Warning } from '../domain/types.js'
import { tokenize } from '../analyze/tokenize.js'
import { displayPath, type Layout } from '../fs/paths.js'
import { readJsonFile } from '../fs/safe-read.js'
import type { ActivePlugin } from './plugins.js'

const McpServerSchema = z
  .object({
    command: z.string().optional(),
    args: z.array(z.string()).optional(),
    url: z.string().optional(),
    type: z.string().optional(),
    env: z.record(z.string(), z.string()).optional()
  })
  .passthrough()

const McpFileSchema = z.object({
  mcpServers: z.record(z.string(), McpServerSchema).default({})
})

const UserConfigSchema = z.object({
  mcpServers: z.record(z.string(), McpServerSchema).default({}),
  projects: z
    .record(
      z.string(),
      z
        .object({
          mcpServers: z.record(z.string(), McpServerSchema).default({}),
          enabledMcpjsonServers: z.array(z.string()).default([]),
          disabledMcpjsonServers: z.array(z.string()).default([])
        })
        .partial()
    )
    .default({})
})

type ServerOrigin = {
  readonly name: string
  readonly config: z.infer<typeof McpServerSchema>
  readonly scope: Scope
  readonly sourcePath: string
  readonly plugin: string | null
}

/**
 * MCP servers are the one context source this tool cannot fully measure offline: the
 * tool schemas they inject are produced by the running server, not by any file on disk.
 * What we can report is which servers are configured, from where, and that their tool
 * schemas plus any server `instructions` land in the prompt at connect time.
 */
export const collectMcp = async (
  layout: Layout,
  plugins: readonly ActivePlugin[]
): Promise<{ items: readonly ContextItem[]; warnings: readonly Warning[] }> => {
  const warnings: Warning[] = []

  const userConfig = await readJsonFile<unknown>(layout.userConfig)
  const parsedUser = UserConfigSchema.safeParse(userConfig.value ?? {})
  if (userConfig.value !== null && !parsedUser.success) {
    warnings.push({
      code: 'user-config-invalid',
      message: `could not read MCP servers from ${displayPath(layout.userConfig, layout)}`,
      path: layout.userConfig
    })
  }

  const userServers: readonly ServerOrigin[] = parsedUser.success
    ? Object.entries(parsedUser.data.mcpServers).map(([name, config]) => ({
        name,
        config,
        scope: 'user' as const,
        sourcePath: layout.userConfig,
        plugin: null
      }))
    : []

  const projectEntry = parsedUser.success ? parsedUser.data.projects[layout.cwd] : undefined
  const projectScoped: readonly ServerOrigin[] = Object.entries(
    projectEntry?.mcpServers ?? {}
  ).map(([name, config]) => ({
    name,
    config,
    scope: 'local' as const,
    sourcePath: layout.userConfig,
    plugin: null
  }))

  const mcpJson = await readJsonFile<unknown>(layout.projectMcpConfig)
  const parsedMcpJson = McpFileSchema.safeParse(mcpJson.value ?? {})
  const enabledList = projectEntry?.enabledMcpjsonServers ?? []
  const disabledList = projectEntry?.disabledMcpjsonServers ?? []

  const projectServers: readonly ServerOrigin[] = parsedMcpJson.success
    ? Object.entries(parsedMcpJson.data.mcpServers).map(([name, config]) => ({
        name,
        config,
        scope: 'project' as const,
        sourcePath: layout.projectMcpConfig,
        plugin: null
      }))
    : []

  const pluginServers = await Promise.all(
    plugins.map(async (plugin): Promise<readonly ServerOrigin[]> => {
      const file = await readJsonFile<unknown>(plugin.mcpConfig)
      if (file.value === null) return []
      const parsed = McpFileSchema.safeParse(file.value)
      if (!parsed.success) return []
      return Object.entries(parsed.data.mcpServers).map(([name, config]) => ({
        name,
        config,
        scope: 'plugin' as const,
        sourcePath: plugin.mcpConfig,
        plugin: plugin.name
      }))
    })
  )

  const all = [...userServers, ...projectScoped, ...projectServers, ...pluginServers.flat()]

  const items = all.map((origin): ContextItem => {
    const approvalPending =
      origin.scope === 'project' &&
      !enabledList.includes(origin.name) &&
      !disabledList.includes(origin.name)

    if (disabledList.includes(origin.name)) {
      warnings.push({
        code: 'mcp-disabled',
        message: `MCP server "${origin.name}" from .mcp.json is disabled for this project`,
        path: origin.sourcePath
      })
    }

    const transport = describeTransport(origin.config)
    const instructionsNote = 'tool schemas + server instructions load at connect time'

    return {
      id: `mcp:${origin.plugin ?? origin.scope}:${origin.name}`,
      label: origin.name,
      kind: 'mcp-server',
      // Server instructions and tool schemas arrive once, at session start, for every
      // connected server — before the user types anything.
      tier: 'always',
      scope: origin.scope,
      ...(origin.plugin === null ? {} : { origin: origin.plugin }),
      path: origin.sourcePath,
      detail: `${transport} · ${
        approvalPending ? 'awaiting project approval' : instructionsNote
      }`,
      // Unknowable offline: the schema payload depends on the live server. Reported as
      // zero rather than guessed, and surfaced as "?" in the UI.
      preloaded: { bytes: 0, tokens: 0 },
      deferred: { bytes: 0, tokens: 0 },
      triggerTerms: tokenize(origin.name),
      triggerPhrases: [],
      modelInvocable: false,
      warnings: []
    }
  })

  return { items, warnings }
}

const hostOf = (url: string): string => {
  try {
    return new URL(url).host
  } catch {
    return url.slice(0, 40)
  }
}

const describeTransport = (config: z.infer<typeof McpServerSchema>): string => {
  if (config.url !== undefined) return `${config.type ?? 'http'} ${hostOf(config.url)}`
  if (config.command !== undefined) return `stdio ${config.command}`
  return 'unknown transport'
}

import { join } from 'node:path'
import { z } from 'zod'
import type { ContextItem, Warning } from '../domain/types.js'
import { displayPath, type Layout } from '../fs/paths.js'
import { fileExists, readJsonFile } from '../fs/safe-read.js'
import type { SettingsBundle } from './settings.js'

const InstalledEntrySchema = z.object({
  scope: z.string().optional(),
  installPath: z.string().min(1),
  version: z.string().optional(),
  installedAt: z.string().optional()
})

const InstalledPluginsSchema = z.object({
  version: z.number().optional(),
  plugins: z.record(z.string(), z.array(InstalledEntrySchema)).default({})
})

const PluginManifestSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  version: z.string().optional()
})

export type ActivePlugin = {
  readonly key: string
  readonly name: string
  readonly installPath: string
  readonly version: string
  readonly skillsDir: string
  readonly agentsDir: string
  readonly mcpConfig: string
}

export type PluginScan = {
  readonly active: readonly ActivePlugin[]
  readonly items: readonly ContextItem[]
  readonly warnings: readonly Warning[]
}

/**
 * A plugin contributes context only when it is BOTH installed on disk AND enabled in
 * settings. The install cache keeps every version ever fetched, so resolving the one
 * active install path per plugin is what keeps skill counts honest.
 */
export const collectPlugins = async (
  layout: Layout,
  settings: SettingsBundle
): Promise<PluginScan> => {
  const parsed = await readJsonFile<unknown>(layout.installedPlugins)
  const warnings: Warning[] = []

  if (parsed.value === null) {
    return { active: [], items: [], warnings: [] }
  }

  const result = InstalledPluginsSchema.safeParse(parsed.value)
  if (!result.success) {
    return {
      active: [],
      items: [],
      warnings: [
        {
          code: 'plugins-manifest-invalid',
          message: `could not understand ${displayPath(layout.installedPlugins, layout)}`,
          path: layout.installedPlugins
        }
      ]
    }
  }

  const enabled = settings.enabledPlugins
  const entries = Object.entries(result.data.plugins)

  const scanned = await Promise.all(
    entries.map(async (entry) => resolveOne(layout, entry, enabled))
  )

  for (const key of Object.keys(enabled)) {
    if (enabled[key] === true && !entries.some(([installedKey]) => installedKey === key)) {
      warnings.push({
        code: 'plugin-enabled-not-installed',
        message: `plugin "${key}" is enabled in settings but is not installed`,
        path: layout.userSettings
      })
    }
  }

  const present = scanned.filter((entry): entry is ResolvedPlugin => entry !== null)

  return {
    active: present.filter((entry) => entry.enabled).map((entry) => entry.plugin),
    items: present.map((entry) => entry.item),
    warnings: [...warnings, ...present.flatMap((entry) => entry.warnings)]
  }
}

type ResolvedPlugin = {
  readonly plugin: ActivePlugin
  readonly item: ContextItem
  readonly enabled: boolean
  readonly warnings: readonly Warning[]
}

/** Picks the newest install entry, matching Claude Code's preference for latest. */
const newestEntry = (
  entries: readonly z.infer<typeof InstalledEntrySchema>[]
): z.infer<typeof InstalledEntrySchema> | null => {
  const sorted = [...entries].sort((a, b) =>
    (b.installedAt ?? '').localeCompare(a.installedAt ?? '')
  )
  return sorted[0] ?? null
}

const resolveOne = async (
  layout: Layout,
  [key, entries]: readonly [string, readonly z.infer<typeof InstalledEntrySchema>[]],
  enabled: Readonly<Record<string, boolean>>
): Promise<ResolvedPlugin | null> => {
  const entry = newestEntry(entries)
  if (entry === null) return null

  const shortName = key.includes('@') ? key.slice(0, key.indexOf('@')) : key
  const manifestPath = join(entry.installPath, '.claude-plugin', 'plugin.json')
  const manifest = await readJsonFile<unknown>(manifestPath)
  const fields = PluginManifestSchema.safeParse(manifest.value ?? {})
  const description = fields.success ? (fields.data.description ?? '') : ''

  const installed = await fileExists(entry.installPath)
  const isEnabled = enabled[key] === true
  const warnings: Warning[] = []

  if (!installed) {
    warnings.push({
      code: 'plugin-path-missing',
      message: `plugin "${key}" install path is gone: ${entry.installPath}`,
      path: layout.installedPlugins
    })
  }

  const plugin: ActivePlugin = {
    key,
    name: shortName,
    installPath: entry.installPath,
    version: entry.version ?? 'unknown',
    skillsDir: join(entry.installPath, 'skills'),
    agentsDir: join(entry.installPath, 'agents'),
    mcpConfig: join(entry.installPath, '.mcp.json')
  }

  const item: ContextItem = {
    id: `plugin:${key}`,
    label: shortName,
    kind: 'plugin',
    // A plugin itself injects nothing; it is a container whose skills and agents do.
    tier: 'metadata',
    scope: 'plugin',
    origin: shortName,
    path: entry.installPath,
    detail: `${isEnabled ? 'enabled' : 'installed but DISABLED'} · v${plugin.version}${
      description.length > 0 ? ` · ${description.slice(0, 60)}` : ''
    }`,
    preloaded: { bytes: 0, tokens: 0 },
    deferred: { bytes: 0, tokens: 0 },
    triggerTerms: [],
    triggerPhrases: [],
    modelInvocable: false,
    warnings
  }

  return { plugin, item, enabled: isEnabled, warnings }
}

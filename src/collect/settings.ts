import { z } from 'zod'
import type { ContextItem, Warning } from '../domain/types.js'
import { displayPath, type Layout } from '../fs/paths.js'
import { readJsonFile } from '../fs/safe-read.js'

const HookCommandSchema = z.object({
  type: z.string().optional(),
  command: z.string().optional()
})

const HookMatcherSchema = z.object({
  matcher: z.string().optional(),
  hooks: z.array(HookCommandSchema).default([])
})

const SettingsSchema = z.object({
  model: z.string().optional(),
  enabledPlugins: z.record(z.string(), z.boolean()).default({}),
  enableAllProjectMcpServers: z.boolean().optional(),
  hooks: z.record(z.string(), z.array(HookMatcherSchema)).default({}),
  permissions: z
    .object({
      allow: z.array(z.string()).default([]),
      deny: z.array(z.string()).default([]),
      ask: z.array(z.string()).default([])
    })
    .partial()
    .optional(),
  outputStyle: z.string().optional()
})

export type Settings = z.infer<typeof SettingsSchema>

export type SettingsBundle = {
  /** Merged view, nearest scope winning, matching Claude Code's precedence. */
  readonly enabledPlugins: Readonly<Record<string, boolean>>
  readonly model: string | null
  readonly hookCount: number
  readonly hookEvents: readonly string[]
  readonly items: readonly ContextItem[]
  readonly warnings: readonly Warning[]
  readonly sources: readonly string[]
}

type LoadedSettings = {
  readonly path: string
  readonly settings: Settings | null
  readonly warning: Warning | null
}

const loadOne = async (path: string): Promise<LoadedSettings> => {
  const parsed = await readJsonFile<unknown>(path)
  if (parsed.value === null) {
    // Absent settings files are the norm; only malformed ones are worth reporting.
    const isMalformed = parsed.reason?.startsWith('malformed JSON') === true
    return {
      path,
      settings: null,
      warning: isMalformed
        ? { code: 'settings-malformed', message: parsed.reason ?? 'malformed', path }
        : null
    }
  }

  const result = SettingsSchema.safeParse(parsed.value)
  if (!result.success) {
    return {
      path,
      settings: null,
      warning: {
        code: 'settings-invalid',
        message: `unexpected shape in ${path}: ${result.error.issues[0]?.message ?? 'invalid'}`,
        path
      }
    }
  }

  return { path, settings: result.data, warning: null }
}

/**
 * Hooks are context-adjacent but belong in this picture: they inject text into the
 * conversation at tool boundaries, which is context the user never typed and cannot
 * see anywhere else.
 */
export const collectSettings = async (layout: Layout): Promise<SettingsBundle> => {
  // Later entries win, so order is user -> project -> project-local.
  const order = [layout.userSettings, layout.projectSettings, layout.projectLocalSettings]
  const loaded = await Promise.all(order.map(loadOne))

  const enabledPlugins = loaded.reduce<Record<string, boolean>>(
    (merged, entry) => ({ ...merged, ...(entry.settings?.enabledPlugins ?? {}) }),
    {}
  )

  const model =
    [...loaded].reverse().find((entry) => entry.settings?.model !== undefined)?.settings?.model ??
    null

  const hookItems = loaded.flatMap((entry) => toHookItems(entry, layout))

  return {
    enabledPlugins,
    model,
    hookCount: hookItems.length,
    hookEvents: [...new Set(hookItems.map((item) => item.detail?.split(' ')[0] ?? ''))].filter(
      (event) => event.length > 0
    ),
    items: hookItems,
    warnings: loaded
      .map((entry) => entry.warning)
      .filter((warning): warning is Warning => warning !== null),
    sources: loaded.filter((entry) => entry.settings !== null).map((entry) => entry.path)
  }
}

const toHookItems = (entry: LoadedSettings, layout: Layout): readonly ContextItem[] => {
  const hooks = entry.settings?.hooks ?? {}

  return Object.entries(hooks).flatMap(([event, matchers]) =>
    matchers.flatMap((matcher, matcherIndex) =>
      matcher.hooks.map((hook, hookIndex): ContextItem => {
        const command = hook.command ?? '(no command)'
        return {
          id: `hook:${entry.path}:${event}:${matcherIndex}:${hookIndex}`,
          label: `${event}${matcher.matcher === undefined ? '' : ` [${matcher.matcher}]`}`,
          kind: 'hook',
          // Hook output enters the conversation only when the event fires.
          tier: 'on-demand',
          scope: entry.path === layout.userSettings ? 'user' : 'project',
          path: entry.path,
          detail: `${event} · ${command.slice(0, 70)}`,
          preloaded: { bytes: 0, tokens: 0 },
          deferred: { bytes: 0, tokens: 0 },
          triggerTerms: [],
          triggerPhrases: [],
          modelInvocable: false,
          warnings: []
        }
      })
    )
  )
}

export const settingsDisplaySources = (bundle: SettingsBundle, layout: Layout): string =>
  bundle.sources.map((path) => displayPath(path, layout)).join(', ')

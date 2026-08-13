import { dirname, isAbsolute, join, resolve } from 'node:path'
import type { ContextItem, Warning } from '../domain/types.js'
import { estimateTokens, withFraming } from '../analyze/tokens.js'
import { ancestorDirectories, displayPath, type Layout } from '../fs/paths.js'
import { readTextFile } from '../fs/safe-read.js'

/** Filenames Claude Code treats as project memory, nearest-directory-wins. */
const MEMORY_FILENAMES = ['CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.md'] as const

/** `@path/to/file` on its own line pulls that file in transitively. */
const IMPORT_PATTERN = /^\s*@([^\s]+)\s*$/gm

const MAX_IMPORT_DEPTH = 5

type Discovered = {
  readonly path: string
  readonly text: string
  readonly viaImport: string | null
}

const resolveImport = (spec: string, fromDir: string, home: string): string => {
  if (spec.startsWith('~/')) return join(home, spec.slice(2))
  if (isAbsolute(spec)) return spec
  return resolve(fromDir, spec)
}

const followImports = async (
  origin: Discovered,
  layout: Layout,
  seen: Set<string>,
  depth: number
): Promise<readonly Discovered[]> => {
  if (depth >= MAX_IMPORT_DEPTH) return []

  const specs = [...origin.text.matchAll(IMPORT_PATTERN)]
    .map((match) => match[1])
    .filter((spec): spec is string => spec !== undefined)

  const nested = await Promise.all(
    specs.map(async (spec): Promise<readonly Discovered[]> => {
      const path = resolveImport(spec, dirname(origin.path), layout.home)
      if (seen.has(path)) return []
      seen.add(path)

      const { value } = await readTextFile(path)
      if (value === null) return []

      const discovered: Discovered = { path, text: value, viaImport: origin.path }
      const deeper = await followImports(discovered, layout, seen, depth + 1)
      return [discovered, ...deeper]
    })
  )

  return nested.flat()
}

/**
 * Walks ancestors of cwd looking for CLAUDE.md/AGENTS.md, then follows `@imports`.
 * Ancestors come first because that is the order they are concatenated in.
 */
export const collectClaudeMd = async (
  layout: Layout
): Promise<{ items: readonly ContextItem[]; warnings: readonly Warning[] }> => {
  const seen = new Set<string>()
  const directories = ancestorDirectories(layout.cwd)

  const found = await Promise.all(
    directories.flatMap((dir) =>
      MEMORY_FILENAMES.map(async (name): Promise<readonly Discovered[]> => {
        const path = join(dir, name)
        if (seen.has(path)) return []
        seen.add(path)

        const { value } = await readTextFile(path)
        if (value === null) return []

        const root: Discovered = { path, text: value, viaImport: null }
        const imported = await followImports(root, layout, seen, 0)
        return [root, ...imported]
      })
    )
  )

  const discovered = found.flat()
  const warnings: Warning[] = []

  const items = discovered.map((entry): ContextItem => {
    const bytes = Buffer.byteLength(entry.text, 'utf8')
    const tokens = withFraming(estimateTokens(entry.text))

    if (tokens > 4000) {
      warnings.push({
        code: 'claude-md-large',
        message: `${displayPath(entry.path, layout)} adds ~${tokens} tokens to every single turn`,
        path: entry.path
      })
    }

    return {
      id: `claude-md:${entry.path}`,
      label: displayPath(entry.path, layout),
      kind: 'claude-md',
      tier: 'always',
      scope: entry.path.startsWith(layout.cwd) ? 'project' : 'user',
      path: entry.path,
      detail:
        entry.viaImport === null
          ? 'project instructions'
          : `imported by ${displayPath(entry.viaImport, layout)}`,
      preloaded: { bytes, tokens },
      deferred: { bytes: 0, tokens: 0 },
      triggerTerms: [],
      triggerPhrases: [],
      modelInvocable: true,
      warnings: []
    }
  })

  return { items, warnings }
}

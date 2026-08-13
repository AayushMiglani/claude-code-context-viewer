import { readFile, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { Dirent } from 'node:fs'

/**
 * Every filesystem read in this tool is best-effort: a missing `~/.claude/agents`
 * or an unreadable plugin cache is normal, not exceptional, and must never take the
 * TUI down. These helpers collapse "absent" and "unreadable" into a null result and
 * surface genuinely surprising errors as a `reason` the caller can show the user.
 */
export type ReadResult<T> = {
  readonly value: T | null
  readonly reason: string | null
}

const ok = <T>(value: T): ReadResult<T> => ({ value, reason: null })
const fail = <T>(reason: string): ReadResult<T> => ({ value: null, reason })

const isMissing = (error: unknown): boolean => {
  const code = (error as NodeJS.ErrnoException | null)?.code
  return code === 'ENOENT' || code === 'ENOTDIR'
}

const describe = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export const readTextFile = async (path: string): Promise<ReadResult<string>> => {
  try {
    return ok(await readFile(path, 'utf8'))
  } catch (error) {
    if (isMissing(error)) return fail(`not found: ${path}`)
    return fail(`could not read ${path}: ${describe(error)}`)
  }
}

export const readJsonFile = async <T>(path: string): Promise<ReadResult<T>> => {
  const text = await readTextFile(path)
  if (text.value === null) return fail(text.reason ?? `could not read ${path}`)
  try {
    return ok(JSON.parse(text.value) as T)
  } catch (error) {
    return fail(`malformed JSON in ${path}: ${describe(error)}`)
  }
}

export const listDirectory = async (path: string): Promise<ReadResult<readonly Dirent[]>> => {
  try {
    return ok(await readdir(path, { withFileTypes: true }))
  } catch (error) {
    if (isMissing(error)) return fail(`not found: ${path}`)
    return fail(`could not list ${path}: ${describe(error)}`)
  }
}

/**
 * Skills and agents are very often symlinked in (a shared `~/.agents` tree, a dotfiles
 * repo, a monorepo checkout). `Dirent.isDirectory()` reports false for a symlink, so
 * classifying entries by dirent alone silently hides most of a real setup — resolve
 * through the link before deciding what an entry is.
 */
export type EntryKind = 'directory' | 'file' | 'other'

export const classifyEntry = async (parent: string, entry: Dirent): Promise<EntryKind> => {
  if (entry.isDirectory()) return 'directory'
  if (entry.isFile()) return 'file'
  if (!entry.isSymbolicLink()) return 'other'

  try {
    // `stat` follows the link; a broken link throws and is reported as 'other'.
    const target = await stat(join(parent, entry.name))
    if (target.isDirectory()) return 'directory'
    if (target.isFile()) return 'file'
    return 'other'
  } catch {
    return 'other'
  }
}

const listByKind = async (
  path: string,
  kind: EntryKind,
  predicate: (name: string) => boolean
): Promise<readonly string[]> => {
  const entries = await listDirectory(path)
  if (entries.value === null) return []

  const classified = await Promise.all(
    entries.value.map(async (entry) => ({
      name: entry.name,
      kind: await classifyEntry(path, entry)
    }))
  )

  return classified
    .filter((entry) => entry.kind === kind && predicate(entry.name))
    .map((entry) => entry.name)
    .sort()
}

export const listSubdirectories = async (path: string): Promise<readonly string[]> =>
  listByKind(path, 'directory', (name) => !name.startsWith('.'))

export const listMarkdownFiles = async (path: string): Promise<readonly string[]> =>
  listByKind(path, 'file', (name) => name.endsWith('.md') && !name.startsWith('.'))

export const fileExists = async (path: string): Promise<boolean> => {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

export const byteSize = async (path: string): Promise<number> => {
  try {
    const info = await stat(path)
    return info.isFile() ? info.size : 0
  } catch {
    return 0
  }
}

import { join } from 'node:path'
import type { ContextItem } from '../domain/types.js'
import { estimateTokens, withFraming } from '../analyze/tokens.js'
import { tokenize } from '../analyze/tokenize.js'
import { displayPath, memoryDir, type Layout } from '../fs/paths.js'
import { byteSize, listMarkdownFiles, readTextFile } from '../fs/safe-read.js'

const INDEX_FILE = 'MEMORY.md'

/**
 * File-based memory has the same two-tier shape as skills: `MEMORY.md` is the index
 * that is always loaded, and the individual memory files are recalled selectively.
 */
export const collectMemory = async (layout: Layout): Promise<readonly ContextItem[]> => {
  const dir = memoryDir(layout)
  const files = await listMarkdownFiles(dir)
  if (files.length === 0) return []

  const indexPath = join(dir, INDEX_FILE)
  const index = await readTextFile(indexPath)

  const indexItem: readonly ContextItem[] =
    index.value === null
      ? []
      : [
          {
            id: 'memory:index',
            label: INDEX_FILE,
            kind: 'memory',
            tier: 'always',
            scope: 'project',
            path: indexPath,
            detail: `memory index · ${displayPath(dir, layout)}`,
            preloaded: {
              bytes: Buffer.byteLength(index.value, 'utf8'),
              tokens: withFraming(estimateTokens(index.value))
            },
            deferred: { bytes: 0, tokens: 0 },
            triggerTerms: [],
            triggerPhrases: [],
            modelInvocable: true,
            warnings: []
          }
        ]

  const entries = await Promise.all(
    files
      .filter((file) => file !== INDEX_FILE)
      .map(async (file): Promise<ContextItem> => {
        const path = join(dir, file)
        const { value } = await readTextFile(path)
        const text = value ?? ''
        return {
          id: `memory:${file}`,
          label: file,
          kind: 'memory',
          tier: 'metadata',
          scope: 'project',
          path,
          detail: firstDescription(text),
          preloaded: { bytes: 0, tokens: 0 },
          deferred: {
            bytes: await byteSize(path),
            tokens: withFraming(estimateTokens(text))
          },
          triggerTerms: tokenize(text),
          triggerPhrases: [],
          modelInvocable: true,
          warnings: []
        }
      })
  )

  return [...indexItem, ...entries]
}

const firstDescription = (text: string): string => {
  const match = /^description:\s*(.+)$/m.exec(text)
  const line = match?.[1]?.trim() ?? ''
  return line.length > 0 ? line.slice(0, 90) : 'recalled by relevance'
}

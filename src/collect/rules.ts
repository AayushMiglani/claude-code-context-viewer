import { join } from 'node:path'
import type { ContextItem } from '../domain/types.js'
import { estimateTokens, withFraming } from '../analyze/tokens.js'
import { tokenize } from '../analyze/tokenize.js'
import { displayPath, type Layout } from '../fs/paths.js'
import { listMarkdownFiles, readTextFile } from '../fs/safe-read.js'

/**
 * `~/.claude/rules/*.md` are global instructions: every file is concatenated into the
 * system prompt on every session, in every project, with no trigger and no opt-out.
 * They are the most expensive context a user owns and the easiest to forget about.
 */
export const collectRules = async (layout: Layout): Promise<readonly ContextItem[]> => {
  const files = await listMarkdownFiles(layout.rulesDir)

  const items = await Promise.all(
    files.map(async (file): Promise<ContextItem | null> => {
      const path = join(layout.rulesDir, file)
      const { value, reason } = await readTextFile(path)
      if (value === null) {
        return {
          id: `rule:${file}`,
          label: file,
          kind: 'rule',
          tier: 'always',
          scope: 'user',
          path,
          detail: reason ?? 'unreadable',
          preloaded: { bytes: 0, tokens: 0 },
          deferred: { bytes: 0, tokens: 0 },
          triggerTerms: [],
          triggerPhrases: [],
          modelInvocable: true,
          warnings: [{ code: 'rule-unreadable', message: reason ?? 'unreadable', path }]
        }
      }

      const bytes = Buffer.byteLength(value, 'utf8')
      return {
        id: `rule:${file}`,
        label: file,
        kind: 'rule',
        tier: 'always',
        scope: 'user',
        path,
        detail: displayPath(path, layout),
        preloaded: { bytes, tokens: withFraming(estimateTokens(value)) },
        deferred: { bytes: 0, tokens: 0 },
        triggerTerms: tokenize(value.slice(0, 400)),
        triggerPhrases: [],
        modelInvocable: true,
        warnings: []
      }
    })
  )

  return items.filter((item): item is ContextItem => item !== null)
}

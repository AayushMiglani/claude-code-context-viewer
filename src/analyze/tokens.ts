/**
 * Token estimation without shipping a tokenizer.
 *
 * Claude's tokenizer is not public, so every number this tool reports is an estimate.
 * ~3.7 chars/token matches Claude usage on English prose and Markdown more closely
 * than the usual 4.0 rule of thumb, which under-counts punctuation-dense config text.
 */
const CHARS_PER_TOKEN = 3.7

/** Per-item overhead for the framing Claude Code wraps around each injected block. */
const ITEM_FRAMING_TOKENS = 8

export const estimateTokens = (text: string): number => {
  if (text.length === 0) return 0
  return Math.ceil(text.length / CHARS_PER_TOKEN)
}

export const estimateTokensFromBytes = (bytes: number): number => {
  if (bytes <= 0) return 0
  return Math.ceil(bytes / CHARS_PER_TOKEN)
}

export const withFraming = (tokens: number): number =>
  tokens === 0 ? 0 : tokens + ITEM_FRAMING_TOKENS

export const formatTokens = (tokens: number): string => {
  if (tokens < 1000) return `${tokens}`
  return `${(tokens / 1000).toFixed(1)}k`
}

export const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

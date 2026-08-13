import { z } from 'zod'

/**
 * When a piece of context enters the model's window.
 *
 * - `always`     — injected into the system prompt verbatim on every turn.
 * - `metadata`   — only a name/description is preloaded; the body is fetched on demand.
 * - `on-demand`  — nothing is preloaded; it enters only after an explicit user action
 *                  (a `/slash` invocation, a tool call, a file read).
 */
export const LOAD_TIERS = ['always', 'metadata', 'on-demand'] as const
export const LoadTierSchema = z.enum(LOAD_TIERS)
export type LoadTier = z.infer<typeof LoadTierSchema>

export const CONTEXT_KINDS = [
  'rule',
  'claude-md',
  'memory',
  'skill',
  'agent',
  'mcp-server',
  'mcp-tool',
  'plugin',
  'hook',
  'output-style'
] as const
export const ContextKindSchema = z.enum(CONTEXT_KINDS)
export type ContextKind = z.infer<typeof ContextKindSchema>

export const SIZE_SCOPES = ['user', 'project', 'local', 'plugin', 'builtin', 'enterprise'] as const
export const ScopeSchema = z.enum(SIZE_SCOPES)
export type Scope = z.infer<typeof ScopeSchema>

export const CostSchema = z.object({
  bytes: z.number().int().min(0),
  tokens: z.number().int().min(0)
})
export type Cost = z.infer<typeof CostSchema>

export const WarningSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  /** Path the reader should open to fix it, when there is one. */
  path: z.string().optional()
})
export type Warning = z.infer<typeof WarningSchema>

/**
 * One addressable unit of context. `preloaded` is what the tier already costs you
 * before you type anything; `deferred` is what it would additionally cost if pulled in.
 */
export const ContextItemSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  kind: ContextKindSchema,
  tier: LoadTierSchema,
  scope: ScopeSchema,
  /** Owning plugin name, for plugin-provided items. */
  origin: z.string().optional(),
  path: z.string().optional(),
  detail: z.string().optional(),
  preloaded: CostSchema,
  deferred: CostSchema,
  /** Terms used for trigger matching, already lowercased. */
  triggerTerms: z.array(z.string()).readonly(),
  /** Verbatim phrases from the description that act as strong triggers. */
  triggerPhrases: z.array(z.string()).readonly(),
  /** True when the model may pick this itself; false when only `/name` reaches it. */
  modelInvocable: z.boolean(),
  warnings: z.array(WarningSchema).readonly()
})
export type ContextItem = z.infer<typeof ContextItemSchema>

export const SnapshotSchema = z.object({
  cwd: z.string().min(1),
  claudeHome: z.string().min(1),
  /** Installed Claude Code version, when it can be resolved. */
  version: z.string().nullable(),
  items: z.array(ContextItemSchema).readonly(),
  warnings: z.array(WarningSchema).readonly(),
  /** Context sources that exist but have no file on disk to measure. */
  unmeasured: z
    .array(z.object({ label: z.string(), why: z.string() }))
    .readonly(),
  /** Paths that were inspected, so the UI can explain empty sections. */
  scanned: z.array(z.string()).readonly()
})
export type Snapshot = z.infer<typeof SnapshotSchema>

export const MATCH_STRENGTHS = ['certain', 'strong', 'weak', 'none'] as const
export const MatchStrengthSchema = z.enum(MATCH_STRENGTHS)
export type MatchStrength = z.infer<typeof MatchStrengthSchema>

export type Match = {
  readonly itemId: string
  readonly score: number
  readonly strength: MatchStrength
  readonly hits: readonly string[]
  /** Set when the match came from an explicit `/name` in the message. */
  readonly explicit: boolean
}

export const emptyCost = (): Cost => ({ bytes: 0, tokens: 0 })

export const addCost = (a: Cost, b: Cost): Cost => ({
  bytes: a.bytes + b.bytes,
  tokens: a.tokens + b.tokens
})

export const sumCosts = (costs: readonly Cost[]): Cost => costs.reduce(addCost, emptyCost())

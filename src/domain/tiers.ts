import type { LoadTier } from './types.js'

type TierPresentation = {
  readonly title: string
  readonly subtitle: string
}

/**
 * Wording matters here: the whole point of the tool is that these three tiers are
 * different, and most confusion about Claude Code context comes from conflating them.
 */
export const TIER_PRESENTATION: Readonly<Record<LoadTier, TierPresentation>> = {
  always: {
    title: 'ALWAYS PRELOADED',
    subtitle: 'in the system prompt verbatim, every turn, no matter what you type'
  },
  metadata: {
    title: 'METADATA PRELOADED',
    subtitle: 'name + description are loaded; body arrives only when invoked'
  },
  'on-demand': {
    title: 'ON DEMAND ONLY',
    subtitle: 'invisible to the model until you explicitly ask for it'
  }
}

export const TIER_ORDER: readonly LoadTier[] = ['always', 'metadata', 'on-demand']

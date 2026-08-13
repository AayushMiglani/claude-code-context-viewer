import type { ContextKind, LoadTier, MatchStrength } from '../domain/types.js'

export const TIER_COLOR: Readonly<Record<LoadTier, string>> = {
  always: 'red',
  metadata: 'yellow',
  'on-demand': 'gray'
}

export const KIND_LABEL: Readonly<Record<ContextKind, string>> = {
  rule: 'rule',
  'claude-md': 'md',
  memory: 'mem',
  skill: 'skill',
  agent: 'agent',
  'mcp-server': 'mcp',
  'mcp-tool': 'tool',
  plugin: 'plug',
  hook: 'hook',
  'output-style': 'style'
}

export const MATCH_BADGE: Readonly<Record<MatchStrength, string>> = {
  certain: '●●●',
  strong: '●●',
  weak: '●',
  none: '   '
}

export const MATCH_COLOR: Readonly<Record<MatchStrength, string>> = {
  certain: 'greenBright',
  strong: 'green',
  weak: 'cyan',
  none: 'gray'
}

export const SCOPE_COLOR: Readonly<Record<string, string>> = {
  user: 'blue',
  project: 'magenta',
  local: 'magenta',
  plugin: 'cyan',
  builtin: 'gray',
  enterprise: 'red'
}

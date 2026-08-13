/**
 * Word extraction shared by the trigger index and the message matcher. Both sides must
 * normalize identically or nothing lines up, so this is the only place that decides
 * what a "term" is.
 */

const STOPWORDS: ReadonlySet<string> = new Set([
  'a', 'about', 'above', 'after', 'again', 'all', 'also', 'am', 'an', 'and', 'any', 'are',
  'as', 'at', 'be', 'because', 'been', 'before', 'being', 'both', 'but', 'by', 'can',
  'cannot', 'could', 'did', 'do', 'does', 'doing', 'done', 'down', 'each', 'either',
  'else', 'etc', 'even', 'ever', 'every', 'for', 'from', 'further', 'had', 'has', 'have',
  'having', 'he', 'her', 'here', 'hers', 'him', 'his', 'how', 'however', 'i', 'if', 'in',
  'into', 'is', 'it', 'its', 'just', 'let', 'like', 'made', 'make', 'many', 'may', 'me',
  'might', 'more', 'most', 'much', 'must', 'my', 'need', 'no', 'nor', 'not', 'now', 'of',
  'off', 'on', 'once', 'one', 'only', 'or', 'other', 'others', 'ought', 'our', 'ours',
  'out', 'over', 'own', 'per', 'rather', 'same', 'shall', 'she', 'should', 'since', 'so',
  'some', 'such', 'than', 'that', 'the', 'their', 'theirs', 'them', 'then', 'there',
  'these', 'they', 'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up',
  'upon', 'us', 'use', 'used', 'using', 'very', 'want', 'wants', 'was', 'we', 'were',
  'what', 'when', 'where', 'whether', 'which', 'while', 'who', 'whom', 'why', 'will',
  'with', 'within', 'would', 'you', 'your', 'yours'
])

/** Short tokens that carry real signal in developer prompts. */
const KEEP_SHORT: ReadonlySet<string> = new Set([
  'ai', 'cd', 'ci', 'cv', 'db', 'go', 'js', 'pr', 'py', 'qa', 'rb', 'rs', 'sh', 'sql',
  'ssh', 'ts', 'ui', 'ux', 'vm', 'api', 'aws', 'css', 'cli', 'dns', 'e2e', 'env', 'gcp',
  'git', 'gql', 'jwt', 'k8s', 'log', 'mcp', 'npm', 'orm', 'rls', 'sdk', 'seo', 'ssr',
  'tdd', 'tui', 'xss'
])

const MIN_LENGTH = 3

/** Collapses trivial plurals so "tests" and "test" index to the same term. */
export const normalizeTerm = (raw: string): string => {
  const term = raw.toLowerCase()
  if (term.length <= 4) return term
  if (term.endsWith('ies')) return `${term.slice(0, -3)}y`
  if (term.endsWith('sses') || term.endsWith('shes') || term.endsWith('ches')) {
    return term.slice(0, -2)
  }
  if (term.endsWith('s') && !term.endsWith('ss') && !term.endsWith('us')) {
    return term.slice(0, -1)
  }
  return term
}

const isUseful = (term: string): boolean => {
  if (STOPWORDS.has(term)) return false
  if (term.length >= MIN_LENGTH) return true
  return KEEP_SHORT.has(term)
}

/** Splits on anything that is not a word character, keeping `.` `+` `#` `-` inside words. */
export const splitWords = (text: string): readonly string[] =>
  text
    .toLowerCase()
    .split(/[^a-z0-9+#._-]+/)
    .flatMap((chunk) => chunk.split(/[._-]+/))
    .filter((chunk) => chunk.length > 0)

export const tokenize = (text: string): readonly string[] => {
  const seen = new Set<string>()
  for (const word of splitWords(text)) {
    const term = normalizeTerm(word)
    if (isUseful(term)) seen.add(term)
  }
  return [...seen]
}

/**
 * Pulls out phrases a skill author marked as literal triggers: quoted or backticked
 * spans in a description ("use when the user says \"diagnose\"") are much stronger
 * evidence than the surrounding prose.
 */
export const extractQuotedPhrases = (text: string): readonly string[] => {
  const phrases = new Set<string>()
  const patterns = [/"([^"]{2,60})"/g, /`([^`]{2,60})`/g, /'([^']{3,60})'/g]

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const phrase = match[1]?.trim().toLowerCase()
      if (phrase !== undefined && phrase.length >= 2) phrases.add(phrase)
    }
  }

  return [...phrases]
}

/** Normalized haystack for substring phrase tests. */
export const phraseHaystack = (text: string): string =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

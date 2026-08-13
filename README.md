# claude-code-context-viewer

A terminal UI that shows what context Claude Code actually loads at the start of a
session — what is preloaded no matter what you type, what only contributes a name and a
description, and what a message you are drafting would pull in.

```
■ in prompt now 6.2k tok │ would load +2.1k │ untapped 176.8k │ 99 items │ 9 ⚠

▼ ALWAYS PRELOADED · 12 items · 2.6k tok in prompt
    in the system prompt verbatim, every turn, no matter what you type
     mcp   cloudwatch                     ?        · stdio uvx · tool schemas + server …
     rule  agents.md                    410        · ~/.claude/rules/agents.md

▼ METADATA PRELOADED · 68 items · 3.6k tok in prompt · 156.0k deferred · 2 triggered
    name + description are loaded; body arrives only when invoked
 ●●  skill tdd                           42     +915 matched: test, driven

▶ ON DEMAND ONLY · 19 items · 0 tok in prompt
╭──────────────────────────────────────────────────────────────────────────╮
│ draft › fix the flaky auth test█                                         │
╰──────────────────────────────────────────────────────────────────────────╯
```

## Why

Claude Code assembles context from rules files, `CLAUDE.md`, skills, subagents, plugins,
MCP servers, memory and hooks. These arrive at different times and cost very different
amounts, and nothing in the CLI shows you the breakdown. The distinction that matters
most is invisible: a skill's *description* is preloaded on every turn, while its *body*
is not — so a 2 MB skill can be nearly free, and sixty verbose descriptions can be
expensive.

## The three tiers

| Tier | When it loads | Examples |
| --- | --- | --- |
| **Always preloaded** | In the system prompt verbatim, every turn | `~/.claude/rules/*.md`, `CLAUDE.md` and its `@imports`, `AGENTS.md`, MCP server instructions, `MEMORY.md` |
| **Metadata preloaded** | Name + description now, body on invocation | model-invocable skills, subagent definitions, individual memories |
| **On demand only** | Unreachable until you act | skills with `disable-model-invocation: true` (only `/name` reaches them), hook output |

## Install

```bash
git clone https://github.com/AayushMiglani/claude-code-context-viewer.git
cd claude-code-context-viewer
npm install
npm run build
```

## Usage

```bash
npm run dev                                  # live TUI for the current directory
node dist/index.js --cwd ~/some/project      # inspect another project
node dist/index.js --simulate "fix the auth bug"   # one-shot, no TTY needed
node dist/index.js --json                    # machine-readable snapshot
node dist/index.js --help
```

In the TUI, type to draft a message. Nothing is ever sent — matches are scored offline
against each skill's description and shown as `●` weak, `●●` strong, or `●●●` certain
for an explicit `/name`.

| Key | Action |
| --- | --- |
| `↑` `↓` | move the cursor |
| `tab` | fold or unfold the tier under the cursor |
| `^t` | show only what the draft would load |
| `^w` | toggle the inconsistency panel |
| `^f` | switch between draft and filter mode |
| `^r` | rescan the filesystem |
| `^c` | quit |

## Consistency checks

Always-loaded text is asserted to the model as fact on every turn, so a stale claim in
it actively misdirects. The viewer compares that text against what is really on disk and
reports:

- **phantom agents** — preloaded instructions telling the model to use a subagent that
  does not exist
- **phantom hooks** — rules describing hooks as configured when no settings file defines
  any
- **stale model guidance** — routing work to superseded models
- **unloadable skills** — a directory with no `SKILL.md`, or frontmatter with no
  recoverable description
- **untidy frontmatter** — YAML a strict parser rejects but Claude Code still loads
- **weak descriptions** — too thin for the model to match on reliably
- **plugin drift** — enabled but not installed, or an install path that has vanished

## Accuracy and limits

Deliberate choices worth knowing about before trusting a number:

- **Token counts are estimates.** Claude's tokenizer is not public; this uses ~3.7
  characters per token plus a small per-block framing allowance.
- **Trigger matching is a lexical heuristic, not the model's judgement.** It scores word
  and quoted-phrase overlap against each description. Explicit `/name` invocations are
  the only case it can be certain about. It requires more than one shared term, so a
  single common word will not light up half your list.
- **Symlinked skills are followed.** Most real setups symlink skills in from a shared
  directory, and `Dirent.isDirectory()` reports false for a symlink.
- **Frontmatter parsing matches Claude Code's leniency.** Blocks that strict YAML
  rejects are recovered line by line, because the real harness loads them.
- **Only the active plugin install counts.** The plugin cache keeps every version ever
  fetched.
- **Some context cannot be measured from disk**, and every total is therefore a floor.
  Both outputs end with an explicit list: built-in skills compiled into the `claude`
  binary, built-in tool schemas, MCP tool schemas generated at connect time, the base
  system prompt, and conversation history.

## Development

```bash
npm test          # 112 tests
npm run coverage  # thresholds: 80% lines/statements/functions, 75% branches
npm run typecheck
```

## License

MIT

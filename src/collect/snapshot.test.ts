import { mkdtemp, mkdir, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Snapshot } from '../domain/types.js'
import { buildLayout } from '../fs/paths.js'
import { buildSnapshot } from './snapshot.js'

/**
 * Builds a fixture that mirrors the shapes that actually break collectors:
 * symlinked skills, a slash-only skill, a skill directory with no manifest, invalid
 * frontmatter, and a rule that names an agent which does not exist.
 */
const write = async (path: string, contents: string): Promise<void> => {
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(path, contents, 'utf8')
}

const skillFile = (name: string, description: string, extra = ''): string =>
  `---\nname: ${name}\ndescription: ${description}\n${extra}---\n\n# ${name}\n\nBody for ${name}.\n`

let root: string
let snapshot: Snapshot

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'ccx-fixture-'))
  const claudeHome = join(root, '.claude')
  const cwd = join(root, 'project')
  const external = join(root, 'external-skills')

  await mkdir(cwd, { recursive: true })

  await write(join(claudeHome, 'rules', 'style.md'), '# Style\n\nAlways use the **planner** agent.\n')
  await write(
    join(claudeHome, 'settings.json'),
    JSON.stringify({
      enabledPlugins: { 'demo@market': true, 'ghost@market': true },
      hooks: {
        PostToolUse: [{ matcher: 'Edit', hooks: [{ type: 'command', command: 'prettier -w' }] }]
      }
    })
  )

  // A plugin with a stale cached version alongside the active one, plus its own MCP
  // server and agent — the shape that made version resolution worth testing.
  const pluginRoot = join(claudeHome, 'plugins', 'cache', 'market', 'demo')
  const activeInstall = join(pluginRoot, '2.0.0')
  const staleInstall = join(pluginRoot, '1.0.0')

  await write(
    join(claudeHome, 'plugins', 'installed_plugins.json'),
    JSON.stringify({
      version: 2,
      plugins: {
        'demo@market': [
          { scope: 'user', installPath: staleInstall, version: '1.0.0', installedAt: '2026-01-01T00:00:00Z' },
          { scope: 'user', installPath: activeInstall, version: '2.0.0', installedAt: '2026-06-01T00:00:00Z' }
        ]
      }
    })
  )
  await write(
    join(activeInstall, '.claude-plugin', 'plugin.json'),
    JSON.stringify({ name: 'demo', description: 'A demo plugin' })
  )
  await write(
    join(activeInstall, '.mcp.json'),
    JSON.stringify({ mcpServers: { demoServer: { command: 'node', args: ['server.js'] } } })
  )
  await write(
    join(activeInstall, 'skills', 'plugin-skill', 'SKILL.md'),
    skillFile('plugin-skill', 'Does a plugin-provided thing.')
  )
  await write(
    join(activeInstall, 'agents', 'plugin-agent.md'),
    '---\nname: plugin-agent\ndescription: A plugin agent that searches.\ntools:\n  - Read\n  - Grep\n---\n\nAgent instructions.\n'
  )
  await write(
    join(staleInstall, 'skills', 'stale-skill', 'SKILL.md'),
    skillFile('stale-skill', 'Should not be counted.')
  )

  await write(
    join(claudeHome, 'agents', 'reviewer.md'),
    '---\nname: reviewer\ndescription: Reviews code changes.\n---\n\nReview instructions.\n'
  )

  // Memory lives under a slug of the project path.
  const slug = cwd.split('/').join('-')
  await write(
    join(claudeHome, 'projects', slug, 'memory', 'MEMORY.md'),
    '- [Prefers pnpm](pnpm.md) — package manager choice\n'
  )
  await write(
    join(claudeHome, 'projects', slug, 'memory', 'pnpm.md'),
    '---\nname: pnpm\ndescription: The user prefers pnpm over npm\n---\n\nUse pnpm.\n'
  )

  // A user-scoped MCP server plus a project .mcp.json server awaiting approval.
  await write(
    join(root, '.claude.json'),
    JSON.stringify({
      mcpServers: { userServer: { url: 'https://mcp.example.com/sse', type: 'sse' } },
      projects: {}
    })
  )
  await write(
    join(cwd, '.mcp.json'),
    JSON.stringify({ mcpServers: { projectServer: { command: 'python', args: ['-m', 'srv'] } } })
  )

  await write(
    join(claudeHome, 'skills', 'inline-skill', 'SKILL.md'),
    skillFile('inline-skill', 'Reviews code for correctness.')
  )
  await write(
    join(claudeHome, 'skills', 'slash-only-skill', 'SKILL.md'),
    skillFile('slash-only-skill', 'Only reachable explicitly.', 'disable-model-invocation: true\n')
  )
  await write(
    join(claudeHome, 'skills', 'broken-yaml', 'SKILL.md'),
    '---\nname: broken-yaml\ndescription: Still has a description\nargument-hint: <a>  (x: y)\n---\nbody\n'
  )
  await mkdir(join(claudeHome, 'skills', 'no-manifest'), { recursive: true })

  // The case that silently hid 53 of 57 real skills: a symlinked skill directory.
  await write(
    join(external, 'linked-skill', 'SKILL.md'),
    skillFile('linked-skill', 'Formats resumes for applicant tracking systems.')
  )
  await symlink(join(external, 'linked-skill'), join(claudeHome, 'skills', 'linked-skill'), 'dir')

  await write(join(cwd, 'CLAUDE.md'), '# Project\n\nUse pnpm.\n')

  snapshot = await buildSnapshot(buildLayout({ home: root, cwd, claudeHome }))
})

afterAll(() => {
  // Fixture lives under the OS temp dir; leaving it is harmless and avoids rm races.
})

const byLabel = (label: string) => snapshot.items.find((item) => item.label === label)

describe('buildSnapshot', () => {
  it('follows symlinked skill directories', () => {
    expect(byLabel('linked-skill')).toBeDefined()
    expect(byLabel('linked-skill')?.tier).toBe('metadata')
  })

  it('puts rules and CLAUDE.md in the always tier', () => {
    expect(byLabel('style.md')?.tier).toBe('always')
    expect(byLabel('./CLAUDE.md')?.tier).toBe('always')
  })

  it('charges a model-invocable skill for its description only', () => {
    const skill = byLabel('inline-skill')
    expect(skill?.tier).toBe('metadata')
    expect(skill?.preloaded.tokens).toBeGreaterThan(0)
    expect(skill?.deferred.tokens).toBeGreaterThan(0)
  })

  it('charges a slash-only skill nothing until it is invoked', () => {
    const skill = byLabel('slash-only-skill')
    expect(skill?.tier).toBe('on-demand')
    expect(skill?.preloaded.tokens).toBe(0)
    expect(skill?.modelInvocable).toBe(false)
    expect(skill?.deferred.tokens).toBeGreaterThan(0)
  })

  it('keeps a skill usable when only a non-essential field is malformed', () => {
    // Mirrors real behaviour: Claude Code loads such skills, so the viewer must too.
    const skill = byLabel('broken-yaml')
    expect(skill?.tier).toBe('metadata')
    expect(skill?.modelInvocable).toBe(true)
    expect(snapshot.warnings.some((w) => w.code === 'skill-frontmatter-untidy')).toBe(true)
  })

  it('reports a skill directory with no manifest as not loaded', () => {
    const skill = byLabel('no-manifest')
    expect(skill?.modelInvocable).toBe(false)
    expect(snapshot.warnings.some((w) => w.code === 'skill-missing-manifest')).toBe(true)
  })

  it('flags an always-loaded rule that names a non-existent agent', () => {
    const warning = snapshot.warnings.find((w) => w.code === 'phantom-agent-reference')
    expect(warning?.message).toMatch(/planner/)
  })

  it('lists configured hooks as on-demand context', () => {
    const hook = snapshot.items.find((item) => item.kind === 'hook')
    expect(hook?.tier).toBe('on-demand')
    expect(hook?.detail).toMatch(/prettier/)
  })

  it('does not double-count any item', () => {
    const ids = snapshot.items.map((item) => item.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('does not report phantom hooks when hooks are configured', () => {
    expect(snapshot.warnings.some((w) => w.code === 'phantom-hooks')).toBe(false)
  })
})

describe('plugin resolution', () => {
  it('collects skills from the active install only', () => {
    expect(byLabel('plugin-skill')).toBeDefined()
    expect(byLabel('stale-skill')).toBeUndefined()
  })

  it('attributes plugin skills to their owning plugin', () => {
    expect(byLabel('plugin-skill')?.origin).toBe('demo')
    expect(byLabel('plugin-skill')?.scope).toBe('plugin')
  })

  it('collects plugin agents', () => {
    const agent = byLabel('plugin-agent')
    expect(agent?.kind).toBe('agent')
    expect(agent?.tier).toBe('metadata')
    expect(agent?.detail).toMatch(/Read/)
  })

  it('reports a plugin that is enabled but not installed', () => {
    const warning = snapshot.warnings.find((w) => w.code === 'plugin-enabled-not-installed')
    expect(warning?.message).toMatch(/ghost@market/)
  })
})

describe('agents', () => {
  it('collects user agents as metadata-tier', () => {
    const agent = byLabel('reviewer')
    expect(agent?.tier).toBe('metadata')
    expect(agent?.preloaded.tokens).toBeGreaterThan(0)
    expect(agent?.deferred.tokens).toBeGreaterThan(0)
  })

  it('stops flagging a phantom agent once it exists', () => {
    const phantom = snapshot.warnings.find((w) => w.code === 'phantom-agent-reference')
    expect(phantom?.message).not.toMatch(/reviewer/)
  })
})

describe('mcp servers', () => {
  it('collects servers from every configuration source', () => {
    const labels = snapshot.items
      .filter((entry) => entry.kind === 'mcp-server')
      .map((entry) => entry.label)
    expect(labels).toEqual(expect.arrayContaining(['userServer', 'projectServer', 'demoServer']))
  })

  it('treats server context as always-loaded, since it arrives at connect time', () => {
    expect(byLabel('userServer')?.tier).toBe('always')
  })

  it('describes the transport for both stdio and url servers', () => {
    expect(byLabel('userServer')?.detail).toMatch(/mcp\.example\.com/)
    expect(byLabel('projectServer')?.detail).toMatch(/stdio python/)
  })

  it('notes when a project server has not been approved yet', () => {
    expect(byLabel('projectServer')?.detail).toMatch(/awaiting project approval/)
  })
})

describe('memory', () => {
  it('always loads the memory index', () => {
    const index = byLabel('MEMORY.md')
    expect(index?.tier).toBe('always')
    expect(index?.preloaded.tokens).toBeGreaterThan(0)
  })

  it('recalls individual memories on demand rather than preloading them', () => {
    const memory = byLabel('pnpm.md')
    expect(memory?.tier).toBe('metadata')
    expect(memory?.preloaded.tokens).toBe(0)
    expect(memory?.detail).toMatch(/prefers pnpm/i)
  })
})

describe('snapshot metadata', () => {
  it('discloses the sources it cannot measure', () => {
    expect(snapshot.unmeasured.length).toBeGreaterThan(0)
    expect(snapshot.unmeasured.map((entry) => entry.label)).toContain('built-in skills')
  })

  it('records which directories were scanned', () => {
    expect(snapshot.scanned.length).toBeGreaterThan(0)
  })
})

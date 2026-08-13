import { describe, expect, it } from 'vitest'
import { ancestorDirectories, buildLayout, displayPath, memoryDir, projectSlug } from './paths.js'

const layout = buildLayout({ home: '/Users/dev', cwd: '/Users/dev/code/app' })

describe('buildLayout', () => {
  it('derives every context location from home and cwd', () => {
    expect(layout.rulesDir).toBe('/Users/dev/.claude/rules')
    expect(layout.userSkillsDir).toBe('/Users/dev/.claude/skills')
    expect(layout.projectSkillsDir).toBe('/Users/dev/code/app/.claude/skills')
    expect(layout.projectMcpConfig).toBe('/Users/dev/code/app/.mcp.json')
  })

  it('lets the claude home be redirected for fixtures', () => {
    const custom = buildLayout({ home: '/Users/dev', cwd: '/tmp/p', claudeHome: '/tmp/fixture' })
    expect(custom.rulesDir).toBe('/tmp/fixture/rules')
  })
})

describe('projectSlug', () => {
  it('encodes a path the way memory directories are named', () => {
    expect(projectSlug('/Users/dev/code/app')).toBe('-Users-dev-code-app')
  })
})

describe('memoryDir', () => {
  it('points at the slugged project memory folder', () => {
    expect(memoryDir(layout)).toBe('/Users/dev/.claude/projects/-Users-dev-code-app/memory')
  })
})

describe('ancestorDirectories', () => {
  it('walks from the filesystem root down to cwd', () => {
    expect(ancestorDirectories('/Users/dev/code/app')).toEqual([
      '/',
      '/Users',
      '/Users/dev',
      '/Users/dev/code',
      '/Users/dev/code/app'
    ])
  })

  it('handles the root itself', () => {
    expect(ancestorDirectories('/')).toEqual(['/'])
  })
})

describe('displayPath', () => {
  it('abbreviates the claude home, the project and the user home', () => {
    expect(displayPath('/Users/dev/.claude/rules/x.md', layout)).toBe('~/.claude/rules/x.md')
    expect(displayPath('/Users/dev/code/app/CLAUDE.md', layout)).toBe('./CLAUDE.md')
    expect(displayPath('/Users/dev/other/CLAUDE.md', layout)).toBe('~/other/CLAUDE.md')
  })

  it('leaves unrelated absolute paths alone', () => {
    expect(displayPath('/etc/hosts', layout)).toBe('/etc/hosts')
  })
})

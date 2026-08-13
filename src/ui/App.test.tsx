import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createElement } from 'react'
import { render } from 'ink-testing-library'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildLayout, type Layout } from '../fs/paths.js'
import { App } from './App.js'

const settle = (ms = 120): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

let layout: Layout

beforeAll(async () => {
  const root = await mkdtemp(join(tmpdir(), 'ccx-ui-'))
  const claudeHome = join(root, '.claude')
  const cwd = join(root, 'project')

  await mkdir(join(claudeHome, 'rules'), { recursive: true })
  await mkdir(join(claudeHome, 'skills', 'tdd'), { recursive: true })
  await mkdir(cwd, { recursive: true })

  await writeFile(join(claudeHome, 'rules', 'style.md'), '# Style\n\nBe immutable.\n', 'utf8')
  await writeFile(
    join(claudeHome, 'skills', 'tdd', 'SKILL.md'),
    '---\nname: tdd\ndescription: Test-driven development for features and bugs.\n---\n\n# TDD\n\nRed, green, refactor.\n',
    'utf8'
  )

  layout = buildLayout({ home: root, cwd, claudeHome })
})

describe('App', () => {
  it('renders the tier sections once scanning finishes', async () => {
    const { lastFrame, unmount } = render(createElement(App, { layout }))
    await settle()

    const frame = lastFrame() ?? ''
    expect(frame).toContain('ALWAYS PRELOADED')
    expect(frame).toContain('METADATA PRELOADED')
    expect(frame).toContain('ON DEMAND ONLY')
    unmount()
  })

  it('prompts for a draft message before anything is typed', async () => {
    const { lastFrame, unmount } = render(createElement(App, { layout }))
    await settle()

    expect(lastFrame() ?? '').toContain('nothing is sent')
    unmount()
  })

  it('shows what a typed message would pull in', async () => {
    const { lastFrame, stdin, unmount } = render(createElement(App, { layout }))
    await settle()

    stdin.write('test driven work')
    await settle()

    const frame = lastFrame() ?? ''
    expect(frame).toContain('would load')
    expect(frame).toMatch(/tdd/)
    unmount()
  })

  it('discloses what it cannot measure', async () => {
    const { lastFrame, unmount } = render(createElement(App, { layout }))
    await settle()

    expect(lastFrame() ?? '').toContain('not counted')
    unmount()
  })
})

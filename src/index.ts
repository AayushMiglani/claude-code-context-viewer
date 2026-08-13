#!/usr/bin/env node
import { render } from 'ink'
import { createElement } from 'react'
import { buildSnapshot } from './collect/snapshot.js'
import { parseArgs, USAGE } from './cli.js'
import { renderJsonReport, renderTextReport } from './report.js'
import { App } from './ui/App.js'

const write = (text: string): void => {
  process.stdout.write(text)
}

const fail = (message: string): never => {
  process.stderr.write(`${message}\n`)
  process.exit(1)
}

const main = async (): Promise<void> => {
  const options = parseArgs(process.argv.slice(2))

  if (options.help) {
    write(USAGE)
    return
  }

  const nonInteractive = options.simulate !== null || options.json || !process.stdin.isTTY

  if (nonInteractive) {
    const snapshot = await buildSnapshot(options.layout)
    const message = options.simulate ?? ''
    write(
      options.json
        ? renderJsonReport(snapshot, message)
        : renderTextReport(snapshot, message)
    )
    return
  }

  const instance = render(createElement(App, { layout: options.layout }), {
    exitOnCtrlC: false
  })
  await instance.waitUntilExit()
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  fail(`ccx failed: ${message}`)
})

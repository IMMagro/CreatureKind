import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { ecology } from '../src/engine/config.ts'

test('ogni costante dell’ecologia è letta da qualche parte', () => {
  const code = ['../src/', '../server/']
    .map((dir) => new URL(dir, import.meta.url))
    .flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter((f) => f.endsWith('.ts'))
        .map((f) => readFileSync(new URL(f, dir), 'utf8')),
    )
    .join('\n')
  const unused = Object.keys(ecology).filter((key) => !new RegExp(`\\.${key}\\b`).test(code))
  assert.deepEqual(unused, [])
})

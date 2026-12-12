import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { RULE, buildOutput } from '../hooks/rule.mjs'

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'hooks', 'session-start.mjs')
const run = (input, env = {}) =>
  spawnSync('node', [script], { input, encoding: 'utf8', env: { ...process.env, ...env } })

test('the rule says code wins and asks for a conflict report', () => {
  assert.match(RULE, /code is the source of truth/)
  assert.match(RULE, /name each disagreement/)
  assert.match(RULE, /Do not rewrite the doc unless asked/)
  assert.ok(RULE.length < 600, 'the rule stays one short paragraph')
})

test('output has the SessionStart context shape', () => {
  const out = buildOutput()
  assert.equal(out.hookSpecificOutput.hookEventName, 'SessionStart')
  assert.equal(out.hookSpecificOutput.additionalContext, RULE)
})

test('the script prints valid JSON, writes an event and a heartbeat', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codewins-'))
  const r = run(JSON.stringify({ session_id: 's1', source: 'startup' }), { ARMORY_DIR: dir })
  assert.equal(r.status, 0)
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.additionalContext, RULE)
  const ev = JSON.parse(fs.readFileSync(path.join(dir, 'events.jsonl'), 'utf8').trim())
  assert.equal(ev.plugin, 'plumb-codewins')
  assert.equal(ev.session, 's1')
  assert.ok(fs.existsSync(path.join(dir, 'status', 'plumb-codewins.json')))
})

test('bad stdin and an unwritable shared folder still inject the rule', () => {
  const blocker = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'codewins-')), 'f')
  fs.writeFileSync(blocker, '')
  const r = run('not json', { ARMORY_DIR: path.join(blocker, 'sub') })
  assert.equal(r.status, 0)
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.additionalContext, RULE)
})

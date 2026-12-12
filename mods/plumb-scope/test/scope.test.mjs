import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SCOPE_FILE, decide, findScope, globToRegExp, parseScope } from '../hooks/scope-lib.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'scope-'))
const m = (g, p) => globToRegExp(g).test(p)

test('globs', () => {
  assert.equal(m('src/auth/**', 'src/auth/a.ts'), true)
  assert.equal(m('src/auth/**', 'src/auth/deep/b.ts'), true)
  assert.equal(m('src/auth/**', 'src/authz/a.ts'), false)
  assert.equal(m('*.md', 'a.md'), true)
  assert.equal(m('*.md', 'docs/a.md'), false)
  assert.equal(m('**/*.test.ts', 'src/x/a.test.ts'), true)
  assert.equal(m('**/*.test.ts', 'a.test.ts'), true)
  assert.equal(m('docs', 'docs/a.md'), true, 'a bare folder covers what is under it')
  assert.equal(m('docs', 'docs2/a.md'), false)
  assert.equal(m('docs/', 'docs/a.md'), true)
  assert.equal(m('a?.ts', 'ab.ts'), true)
  assert.equal(m('a.ts', 'aXts'), false, 'dots are literal')
  assert.equal(m('./src/**', 'src/a.ts'), true)
})

test('parseScope validates', () => {
  assert.deepEqual(parseScope('{"allow":["a/**"],"mode":"deny","note":"n"}'), { allow: ['a/**'], mode: 'deny', note: 'n' })
  assert.equal(parseScope('{"allow":["a"]}').mode, 'ask')
  assert.ok(parseScope('{"allow":[]}').error)
  assert.ok(parseScope('{"allow":[1]}').error)
  assert.ok(parseScope('nope').error)
})

test('findScope walks up', () => {
  const b = tmp()
  fs.mkdirSync(path.join(b, '.claude'))
  fs.writeFileSync(path.join(b, SCOPE_FILE), '{}')
  fs.mkdirSync(path.join(b, 'src/deep'), { recursive: true })
  assert.equal(findScope(path.join(b, 'src/deep')).root, b)
  assert.equal(findScope(tmp()), undefined)
})

const scope = { allow: ['src/auth/**', 'docs'], mode: 'ask', note: '' }
const r = '/p'
const d = (tool, file, over = {}) => decide({ tool, input: { file_path: file }, cwd: r, scope, root: r, ...over })

test('in-scope edits pass, others are stopped with the do-nothing line', () => {
  assert.equal(d('Edit', '/p/src/auth/login.ts').decision, 'allow')
  assert.equal(d('Write', 'docs/new.md').decision, 'allow', 'relative path')
  const out = d('Edit', '/p/src/db/x.ts')
  assert.equal(out.decision, 'ask')
  assert.match(out.reason, /not in the declared scope/)
  assert.match(out.reason, /Doing nothing is a valid result/)
  assert.equal(d('Edit', '/q/elsewhere.ts', {}).decision, 'ask')
  assert.match(d('Edit', '/q/elsewhere.ts').reason, /outside the project/)
})

test('deny mode denies; reads and no-scope pass; the scope file is protected', () => {
  assert.equal(d('Edit', '/p/x.ts', { scope: { ...scope, mode: 'deny' } }).decision, 'deny')
  assert.equal(d('Read', '/p/x.ts').decision, 'allow')
  assert.equal(d('Edit', '/p/x.ts', { scope: undefined }).decision, 'allow')
  assert.equal(d('Edit', '/p/.claude/plumb-scope.json').decision, 'deny')
  assert.equal(d('Edit', '/p/.claude/plumb-scope.json', { scope: { ...scope, allow: ['**'] } }).decision, 'deny')
  assert.equal(decide({ tool: 'Edit', input: {}, scope, root: r }).decision, 'allow')
})

function hook(cwd, input, script = 'scope.mjs') {
  return spawnSync('node', [path.join(root, 'hooks', script)], { input: JSON.stringify({ cwd, ...input }), encoding: 'utf8', env: { ...process.env, ARMORY_DIR: tmp(), CLAUDE_PROJECT_DIR: '' } })
}

test('the hook script: no scope file, no output; with one, it asks', () => {
  const b = tmp()
  const call = { tool_name: 'Edit', tool_input: { file_path: path.join(b, 'src/db/x.ts') } }
  assert.equal(hook(b, call).stdout, '')
  fs.mkdirSync(path.join(b, '.claude'))
  fs.writeFileSync(path.join(b, SCOPE_FILE), JSON.stringify({ allow: ['src/auth/**'] }))
  const out = JSON.parse(hook(b, call).stdout).hookSpecificOutput
  assert.equal(out.permissionDecision, 'ask')
  assert.equal(hook(b, { tool_name: 'Edit', tool_input: { file_path: path.join(b, 'src/auth/a.ts') } }).stdout, '')
})

test('a broken scope file makes the hook ask instead of dropping the limit', () => {
  const b = tmp()
  fs.mkdirSync(path.join(b, '.claude'))
  fs.writeFileSync(path.join(b, SCOPE_FILE), '{oops')
  const out = JSON.parse(hook(b, { tool_name: 'Write', tool_input: { file_path: path.join(b, 'a.ts') } }).stdout).hookSpecificOutput
  assert.equal(out.permissionDecision, 'ask')
  assert.match(out.permissionDecisionReason, /unreadable/)
})

test('the session note appears only with a scope', () => {
  const b = tmp()
  assert.equal(hook(b, {}, 'session-start.mjs').stdout, '')
  fs.mkdirSync(path.join(b, '.claude'))
  fs.writeFileSync(path.join(b, SCOPE_FILE), JSON.stringify({ allow: ['src/auth/**'], note: 'login bug' }))
  const ctx = JSON.parse(hook(b, {}, 'session-start.mjs').stdout).hookSpecificOutput.additionalContext
  assert.match(ctx, /src\/auth\/\*\*/)
  assert.match(ctx, /login bug/)
})

test('scope.mjs sets, shows and clears', () => {
  const b = tmp()
  const run = (...a) => spawnSync('node', [path.join(root, 'skills/scope/scope.mjs'), ...a], { cwd: b, encoding: 'utf8' })
  assert.match(run('show').stdout, /no scope is set/)
  assert.equal(run('set').status, 2)
  assert.match(run('set', '--deny', '--note', 'why', 'src/a/**', 'docs').stdout, /scope set \(deny\)/)
  const saved = JSON.parse(fs.readFileSync(path.join(b, SCOPE_FILE), 'utf8'))
  assert.deepEqual(saved, { allow: ['src/a/**', 'docs'], mode: 'deny', note: 'why' })
  assert.match(run('show').stdout, /"deny"/)
  assert.match(run('clear').stdout, /cleared/)
  assert.equal(fs.existsSync(path.join(b, SCOPE_FILE)), false)
  assert.equal(run('bogus').status, 2)
})

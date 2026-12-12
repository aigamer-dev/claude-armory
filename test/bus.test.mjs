import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'armory-bus-'))
process.env.ARMORY_DIR = tmp
const bus = await import('../shared/armory-bus.mjs')

test('appends events and reads them back with filters', () => {
  assert.equal(bus.appendEvent({ plugin: 'a', kind: 'read', path: '/x' }), true)
  assert.equal(bus.appendEvent({ plugin: 'b', kind: 'edit', path: '/y' }), true)
  assert.equal(bus.readEvents().length, 2)
  assert.equal(bus.readEvents({ plugin: 'a' }).length, 1)
  assert.equal(bus.readEvents({ kind: 'edit' })[0].path, '/y')
  assert.equal(bus.readEvents({ since: Date.now() + 10_000 }).length, 0)
})

test('a line never exceeds the atomic append size', () => {
  const line = bus.eventLine({ plugin: 'a', kind: 'k', path: 'p'.repeat(9000), detail: 'd'.repeat(9000) })
  assert.ok(Buffer.byteLength(line) <= bus.MAX_LINE_BYTES)
  assert.equal(JSON.parse(line).v, 1)
})

test('skips torn and foreign lines', () => {
  fs.appendFileSync(path.join(tmp, 'events.jsonl'), 'not json\n{"v":9,"ts":1}\n{"v":1}\n')
  assert.equal(bus.readEvents().length, 2)
})

test('rotates events past the size limit', () => {
  fs.writeFileSync(path.join(tmp, 'events.jsonl'), 'x'.repeat(bus.MAX_EVENTS_BYTES + 1))
  bus.appendEvent({ plugin: 'a', kind: 'k' })
  assert.ok(fs.existsSync(path.join(tmp, 'events.1.jsonl')))
  assert.ok(fs.statSync(path.join(tmp, 'events.jsonl')).size < 1000)
})

test('heartbeats are fresh, then stale', () => {
  assert.equal(bus.peerFresh('plumb-x'), false)
  bus.heartbeat('plumb-x', '0.1.0', 1000)
  assert.equal(bus.peerFresh('plumb-x', 1000 + 5000), true)
  assert.equal(bus.peerFresh('plumb-x', 1000 + bus.FRESH_MS + 1), false)
})

test('archive index: add, dedupe, match files and folders', () => {
  assert.deepEqual(bus.readArchive(), [])
  bus.addArchive([{ path: '/p/notes/old.md', reason: 'stale' }, { path: '/p/archive', reason: 'folder' }])
  bus.addArchive([{ path: '/p/notes/old.md', reason: 'again' }])
  const items = bus.readArchive()
  assert.equal(items.length, 2)
  assert.equal(bus.isArchived('/p/notes/old.md'), true)
  assert.equal(bus.isArchived('/p/archive/deep/file.md'), true)
  assert.equal(bus.isArchived('/p/archive2/file.md'), false)
  assert.equal(bus.isArchived('/p/notes/new.md'), false)
})

test('never throws when the folder cannot be created', () => {
  const file = path.join(tmp, 'blocker')
  fs.writeFileSync(file, '')
  const saved = process.env.ARMORY_DIR
  process.env.ARMORY_DIR = path.join(file, 'sub')
  assert.equal(bus.appendEvent({ plugin: 'a', kind: 'k' }), false)
  assert.equal(bus.heartbeat('a', '1'), false)
  assert.deepEqual(bus.readEvents(), [])
  assert.deepEqual(bus.readArchive(), [])
  process.env.ARMORY_DIR = saved
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const canonical = fs.readFileSync(path.join(root, 'shared', 'armory-bus.mjs'), 'utf8')

test('every vendored armory-bus.mjs is identical to shared/armory-bus.mjs', () => {
  const copies = fs.readdirSync(path.join(root, 'mods')).map((n) => path.join(root, 'mods', n, 'hooks', 'armory-bus.mjs')).filter((f) => fs.existsSync(f))
  assert.ok(copies.length >= 5, 'the plumb hook plugins vendor the bus')
  for (const f of copies) assert.equal(fs.readFileSync(f, 'utf8'), canonical, `${path.relative(root, f)} differs; run node scripts/sync-bus.mjs`)
})

test('every marketplace entry points at a folder with a matching plugin.json', () => {
  const market = JSON.parse(fs.readFileSync(path.join(root, '.claude-plugin', 'marketplace.json'), 'utf8'))
  for (const p of market.plugins) {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, p.source, '.claude-plugin', 'plugin.json'), 'utf8'))
    assert.equal(manifest.name, p.name)
  }
  const bundle = JSON.parse(fs.readFileSync(path.join(root, 'mods', 'plumb', '.claude-plugin', 'plugin.json'), 'utf8'))
  const names = new Set(market.plugins.map((p) => p.name))
  for (const d of bundle.dependencies) assert.ok(names.has(d), `${d} is in the marketplace`)
})

test('plugin versions are consistent with what the hooks report', () => {
  for (const [dir, file] of [['plumb-codewins', 'session-start.mjs'], ['plumb-trace', 'trace.mjs'], ['plumb-gate', 'gate.mjs'], ['plumb-scope', 'scope.mjs']]) {
    const v = JSON.parse(fs.readFileSync(path.join(root, 'mods', dir, '.claude-plugin', 'plugin.json'), 'utf8')).version
    assert.match(fs.readFileSync(path.join(root, 'mods', dir, 'hooks', file), 'utf8'), new RegExp(`VERSION = '${v.replace(/\./g, '\\.')}'`), dir)
  }
})

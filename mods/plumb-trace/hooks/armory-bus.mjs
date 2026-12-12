// armory-bus: the small shared contract between claude-armory plugins (schema v1).
//
// Canonical copy. Each plugin vendors an identical copy as hooks/armory-bus.mjs
// (a plugin install copies only its own folder). Run `node scripts/sync-bus.mjs`
// after editing this file; test/bus-sync.test.mjs fails when a copy differs.
//
// The folder is local only (default ~/.claude/armory, or $ARMORY_DIR). It holds:
//   events.jsonl      append-only, one JSON object per line
//   status/<plugin>.json   heartbeat: plugin, version, time
//   archive.json      index of archived files: { v, items: [{ path, archivedAt, reason }] }
// It stores paths and kinds only, never file contents or prompts. Every function
// tolerates a missing or unreadable folder and never throws, so a plugin works alone.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const SCHEMA = 1
/** Rotate events.jsonl past this size; one previous file is kept. */
export const MAX_EVENTS_BYTES = 1024 * 1024
/** A line must stay under the atomic-append limit of a pipe-sized write. */
export const MAX_LINE_BYTES = 3500
/** A heartbeat older than this means the plugin is not running. */
export const FRESH_MS = 24 * 60 * 60 * 1000

export function dir() {
  return process.env.ARMORY_DIR || path.join(os.homedir(), '.claude', 'armory')
}

function ensure(sub) {
  const d = sub ? path.join(dir(), sub) : dir()
  fs.mkdirSync(d, { recursive: true, mode: 0o700 })
  return d
}

function clip(value, max) {
  if (value == null) return undefined
  const s = String(value)
  return s.length > max ? s.slice(0, max - 1) + '…' : s
}

/** Build one event line, trimmed until it fits. Exported for tests. */
export function eventLine(fields, now = Date.now()) {
  const ev = {
    v: SCHEMA,
    ts: now,
    plugin: clip(fields.plugin, 40),
    kind: clip(fields.kind, 40),
    session: clip(fields.session, 80),
    agent: clip(fields.agent, 80),
    path: clip(fields.path, 600),
    detail: clip(fields.detail, 300),
  }
  for (const k of Object.keys(ev)) if (ev[k] === undefined) delete ev[k]
  let line = JSON.stringify(ev)
  if (Buffer.byteLength(line) > MAX_LINE_BYTES && ev.detail) {
    delete ev.detail
    line = JSON.stringify(ev)
  }
  if (Buffer.byteLength(line) > MAX_LINE_BYTES && ev.path) {
    ev.path = ev.path.slice(0, 200)
    line = JSON.stringify(ev)
  }
  return line
}

/** Append one event. Returns true when written. */
export function appendEvent(fields) {
  try {
    const d = ensure()
    const file = path.join(d, 'events.jsonl')
    try {
      if (fs.statSync(file).size > MAX_EVENTS_BYTES) fs.renameSync(file, path.join(d, 'events.1.jsonl'))
    } catch {
      // no file yet
    }
    fs.appendFileSync(file, eventLine(fields) + '\n', { mode: 0o600 })
    return true
  } catch {
    return false
  }
}

/** Read events, newest file last. Skips lines that do not parse. */
export function readEvents({ since = 0, plugin, kind } = {}) {
  const out = []
  for (const name of ['events.1.jsonl', 'events.jsonl']) {
    let text
    try {
      text = fs.readFileSync(path.join(dir(), name), 'utf8')
    } catch {
      continue
    }
    for (const line of text.split('\n')) {
      if (!line) continue
      try {
        const ev = JSON.parse(line)
        if (ev.v !== SCHEMA || typeof ev.ts !== 'number') continue
        if (ev.ts < since) continue
        if (plugin && ev.plugin !== plugin) continue
        if (kind && ev.kind !== kind) continue
        out.push(ev)
      } catch {
        // a torn or foreign line
      }
    }
  }
  return out
}

export function heartbeat(plugin, version, now = Date.now()) {
  try {
    const d = ensure('status')
    const file = path.join(d, `${plugin.replace(/[^\w-]/g, '-')}.json`)
    const tmp = `${file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify({ v: SCHEMA, plugin, version, ts: now }), { mode: 0o600 })
    fs.renameSync(tmp, file)
    return true
  } catch {
    return false
  }
}

/** True when another plugin has a fresh heartbeat. */
export function peerFresh(plugin, now = Date.now()) {
  try {
    const file = path.join(dir(), 'status', `${plugin.replace(/[^\w-]/g, '-')}.json`)
    const hb = JSON.parse(fs.readFileSync(file, 'utf8'))
    return hb.v === SCHEMA && typeof hb.ts === 'number' && now - hb.ts < FRESH_MS
  } catch {
    return false
  }
}

export function readArchive() {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(dir(), 'archive.json'), 'utf8'))
    if (data && data.v === SCHEMA && Array.isArray(data.items)) {
      return data.items.filter((i) => i && typeof i.path === 'string')
    }
  } catch {
    // missing or unreadable
  }
  return []
}

/** Add archived files to the index (atomic write). Items: { path, reason }. */
export function addArchive(items, now = Date.now()) {
  try {
    const d = ensure()
    const known = new Map(readArchive().map((i) => [i.path, i]))
    for (const it of items) {
      if (!it || typeof it.path !== 'string') continue
      known.set(it.path, { path: it.path, archivedAt: now, reason: clip(it.reason, 200) || '' })
    }
    const file = path.join(d, 'archive.json')
    const tmp = `${file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify({ v: SCHEMA, items: [...known.values()] }, null, 2), { mode: 0o600 })
    fs.renameSync(tmp, file)
    return true
  } catch {
    return false
  }
}

/** True when `target` is an archived file, or sits inside an archived folder. */
export function isArchived(target, items = readArchive()) {
  const t = path.resolve(target)
  return items.some((i) => {
    const a = path.resolve(i.path)
    return t === a || t.startsWith(a + path.sep)
  })
}

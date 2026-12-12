#!/usr/bin/env node
// SessionStart hook: one line so the agent knows why a read may be refused.
import { readFileSync } from 'node:fs'
import { readArchive } from './armory-bus.mjs'

try {
  readFileSync(0, 'utf8')
} catch {
  // no stdin
}
const n = readArchive().length
const note =
  'plumb-gate is active: files in _archive/ or .archive/ folders, files listed as archived' +
  (n ? ` (${n} indexed)` : '') +
  ', and files whose frontmatter says status: stale|archived|superseded|obsolete are blocked. ' +
  'If a read is refused, do not work around it; tell the user.'
process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: note } }))

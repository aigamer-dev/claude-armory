#!/usr/bin/env node
// SessionStart hook: inject the code-wins rule, and tell the shared folder we ran.
import { readFileSync } from 'node:fs'
import { appendEvent, heartbeat } from './armory-bus.mjs'
import { buildOutput } from './rule.mjs'

const VERSION = '0.1.0'
let input = {}
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}')
} catch {
  // no or bad stdin: still inject the rule
}
heartbeat('plumb-codewins', VERSION)
appendEvent({ plugin: 'plumb-codewins', kind: 'rule.injected', session: input.session_id, detail: input.source })
process.stdout.write(JSON.stringify(buildOutput()))

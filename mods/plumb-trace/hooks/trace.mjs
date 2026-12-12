#!/usr/bin/env node
// PostToolUse hook: one event per tool call, plus a flag when the call looks like a detour.
import { readFileSync } from 'node:fs'
import { appendEvent, heartbeat, isArchived, readArchive } from './armory-bus.mjs'
import { classify } from './trace-lib.mjs'

const VERSION = '0.1.0'
try {
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
  const items = readArchive()
  const events = classify({
    tool: input.tool_name,
    input: input.tool_input,
    cwd: input.cwd,
    archived: (f) => isArchived(f, items),
  })
  for (const e of events) {
    appendEvent({ plugin: 'plumb-trace', session: input.session_id, agent: input.agent_id, ...e })
  }
  heartbeat('plumb-trace', VERSION)
} catch {
  // a logger must never disturb the session
}

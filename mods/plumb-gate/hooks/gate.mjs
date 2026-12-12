#!/usr/bin/env node
// PreToolUse hook: deny (or ask) when a call would read or change an archived or stale-tagged file.
// On any internal error it allows the call: a broken gate must not brick the session.
import { readFileSync } from 'node:fs'
import { appendEvent, heartbeat, readArchive } from './armory-bus.mjs'
import { decide } from './gate-lib.mjs'

const VERSION = '0.1.0'
try {
  if (process.env.PLUMB_GATE === 'off') process.exit(0)
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
  const result = decide({
    tool: input.tool_name,
    input: input.tool_input,
    cwd: input.cwd,
    agentType: input.agent_type,
    items: readArchive(),
    mode: process.env.PLUMB_GATE_MODE === 'ask' ? 'ask' : 'deny',
  })
  heartbeat('plumb-gate', VERSION)
  if (result.decision !== 'allow') {
    appendEvent({ plugin: 'plumb-gate', kind: `gate.${result.decision}`, session: input.session_id, agent: input.agent_id, path: result.path, detail: input.tool_name })
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: result.decision, permissionDecisionReason: result.reason },
      }),
    )
  }
} catch {
  // allow
}

#!/usr/bin/env node
// Skill-scoped PreToolUse hook for /plumb-memory:prune. On an internal error it denies: report-only must hold.
import { readFileSync } from 'node:fs'
import { decide } from './guard-lib.mjs'

let out
try {
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
  out = decide({ tool: input.tool_name, input: input.tool_input })
} catch {
  out = { decision: 'deny', reason: 'plumb-memory guard could not read the call, so it blocked it.' }
}
if (out.decision !== 'allow') {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: out.decision, permissionDecisionReason: out.reason } }))
}

#!/usr/bin/env node
// PreToolUse hook: stop edits outside the scope in <project>/.claude/plumb-scope.json. No file, no effect.
// A scope file that exists but cannot be read makes the hook ask, so a typo does not silently drop the limit.
import { readFileSync } from 'node:fs'
import { appendEvent, heartbeat } from './armory-bus.mjs'
import { decide, findScope, parseScope } from './scope-lib.mjs'

const VERSION = '0.1.0'
const say = (decision, reason) =>
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: reason } }))
try {
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
  const found = findScope(process.env.CLAUDE_PROJECT_DIR || input.cwd)
  if (found) {
    heartbeat('plumb-scope', VERSION)
    const parsed = parseScope(readFileSync(found.file, 'utf8'))
    if (parsed.error) {
      say('ask', `plumb-scope: ${found.file} is unreadable (${parsed.error}), so the scope cannot be checked. Approve this edit only if it is intended.`)
    } else {
      const r = decide({ tool: input.tool_name, input: input.tool_input, cwd: input.cwd, scope: parsed, root: found.root })
      if (r.decision !== 'allow') {
        appendEvent({ plugin: 'plumb-scope', kind: `scope.${r.decision}`, session: input.session_id, agent: input.agent_id, path: r.path, detail: input.tool_name })
        say(r.decision, r.reason)
      }
    }
  }
} catch {
  // allow
}

#!/usr/bin/env node
// SessionStart hook: when a scope is declared, tell the agent so it plans inside it.
import { readFileSync } from 'node:fs'
import { findScope, parseScope } from './scope-lib.mjs'

try {
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}')
  const found = findScope(process.env.CLAUDE_PROJECT_DIR || input.cwd)
  const scope = found && parseScope(readFileSync(found.file, 'utf8'))
  if (scope && !scope.error) {
    const note =
      `plumb-scope: this task may change only ${scope.allow.join(', ')}${scope.note ? ` (${scope.note})` : ''}. ` +
      'Edits elsewhere are stopped. If the work needs more, or nothing needs changing, say so in your reply; that is a valid result.'
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: note } }))
  }
} catch {
  // no scope note
}

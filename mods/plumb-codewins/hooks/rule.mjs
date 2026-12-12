/** The one rule this plugin injects at the start of every session. */
export const RULE = [
  'Source of truth: the code is the source of truth, not the written word about it.',
  'When a doc, plan, note, CLAUDE.md/AGENTS.md line, TODO or comment disagrees with the code,',
  'follow the code, and in your reply name each disagreement (the file, what it says, what the code does).',
  'Do not rewrite the doc unless asked; report it so the owner can decide.',
].join(' ')

/** The JSON a SessionStart hook prints to add context. */
export function buildOutput() {
  return {
    hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: RULE },
  }
}

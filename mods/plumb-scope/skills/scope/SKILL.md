---
name: scope
description: Declare which files this task may change (set), show the current scope, or clear it. Edits outside the scope are stopped by plumb-scope. Only the user types this.
disable-model-invocation: true
allowed-tools: Bash(node *)
argument-hint: set <pattern>... | show | clear
---

Run the script with the user's arguments and show its output:

```bash
node "${CLAUDE_SKILL_DIR}/scope.mjs" $ARGUMENTS
```

Patterns are relative to the project folder: `src/auth/**` is a whole tree, `*.md` is one folder, a bare folder name such as `docs` covers everything under it. `set` asks before an out-of-scope edit by default; add `--deny` to refuse, and `--note "why"` to remember the reason. Say that the scope applies to the file-editing tools (`Edit`, `Write`, `MultiEdit`, `NotebookEdit`) and not to shell commands.

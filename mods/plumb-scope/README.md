# plumb-scope

Keeps a task inside the files it should touch. You declare a scope; edits outside it are stopped, and the agent is told that **doing nothing, or reporting that the work needs more, is a valid result**.

## Install

```bash
claude plugin install plumb-scope@claude-armory
```

## Use

Type this in the project (only you can; the agent cannot):

```
/plumb-scope:scope set src/auth/** tests/auth/** --note "login bug"
/plumb-scope:scope show
/plumb-scope:scope clear
```

Patterns are relative to the project folder.

| Pattern | Matches |
|---|---|
| `src/auth/**` | everything under `src/auth` |
| `*.md` | Markdown files in the project root only |
| `**/*.test.ts` | test files anywhere |
| `docs` or `docs/` | everything under `docs` |

The scope is saved in `<project>/.claude/plumb-scope.json`. With no file, the plugin does nothing.

| Option | Effect |
|---|---|
| (default) | an edit outside the scope **asks** you |
| `--deny` | an edit outside the scope is refused |
| `--note "text"` | remembered reason, shown to the agent at session start |

## What it covers

- `Edit`, `Write`, `MultiEdit` and `NotebookEdit` calls, in the main session and in subagents.
- The scope file itself: the agent cannot edit it, so it cannot widen its own scope.
- A broken scope file makes the hook ask instead of silently dropping the limit.
- A `SessionStart` note tells the agent the scope, so it plans inside it.

## Limits

- **Shell commands are not covered.** `sed -i`, `echo > file`, `git checkout` and scripts can still change files. Pair it with a sandbox or permission rules if that matters.
- It limits where the agent may edit, not what it edits. It will not stop a wrong change inside the scope.
- Scope helps with a real problem (on already-fixed issues, five models still made unneeded changes in 35% to 65% of cases) but no study shows that a path allowlist fixes it. The "doing nothing is valid" line is advice to the model, not a block.
- Too narrow a scope makes the agent stop and ask often. Start wide and narrow it.

## Tests

```bash
node --test "mods/plumb-scope/test/*.test.mjs"
```

# plumb-trace

Measures agent detours instead of guessing at them. A `PostToolUse` hook logs every tool call to the shared armory folder and flags the ones that look like a detour; a skill prints the report.

## Install

```bash
claude plugin install plumb-trace@claude-armory
```

## What it logs

One event per tool call: time, session, agent, tool name and the file path when the call names one. For a shell call it keeps only the program name (`grep`, `curl`), never the arguments, because a command line can hold secrets. It never stores file contents or prompts.

It adds a flag event when a call:

| Flag | Meaning |
|---|---|
| `detour.archived` | reads or edits a file that [plumb-sweep](../plumb-sweep) archived (listed in `archive.json`) |
| `detour.stale` | reads or edits a Markdown or text file whose frontmatter says `status: stale`, `archived`, `superseded` or `obsolete` |
| `detour.outside` | edits a file outside the project directory |

## Report

`/plumb-trace:trace-report` prints the calls by tool and every flag. Options: `--session <id>`, `--hours <n>` (default 24).

## Limits

- Flags are heuristics, not proof. A read of a stale file can be exactly what the task needed.
- A shell command that reads a file (`cat old.md`) is logged by program name only, so it is not flagged.
- The log rotates at 1 MiB and keeps one previous file.
- There is no token or time split yet: transcript token fields undercount, so this plugin logs events and leaves cost to [runway](../runway).

## Tests

```bash
node --test "mods/plumb-trace/test/*.test.mjs"
```

# plumb-gate

Stops old notes and plans from steering the agent. A `PreToolUse` hook denies reads, searches and edits of archived files and files tagged stale.

## Install

```bash
claude plugin install plumb-gate@claude-armory
```

## What is blocked

| Target | Rule |
|---|---|
| A file inside a `_archive/` or `.archive/` folder | `Read`, `Edit`, `Write`, `MultiEdit`, `NotebookEdit`, `Grep` and `Glob` are denied |
| A path listed in the shared `archive.json` index (written by [plumb-sweep](../plumb-sweep)) | the same |
| A `.md`, `.mdx`, `.markdown` or `.txt` file whose frontmatter says `status: stale`, `archived`, `superseded` or `obsolete` | `Read` and `Edit`/`Write` are denied |
| A shell command that names an archived path | denied, except metadata commands (`ls`, `mkdir`, `stat`, `test`, `pwd`) and `mv <files> <archive>` (moving a file in is how it gets archived) |
| A recursive search (`grep -r`, `rg`, `find`, `ag`, `ack`, `fd`, `tree`) from a folder that holds an archive | denied unless the command names the archive folder (for example `--exclude-dir=_archive` or `--glob '!_archive'`) |

A plain folder called `archive` is not enough on its own: add it to the index with plumb-sweep, or rename it `_archive`.

The reason text tells the agent not to work around the block and to tell you. Agents of the `plumb-sweep` plugin are exempt, because reading stale files to check them is their job.

## Tag a file

```markdown
---
status: stale
---
```

## Controls

| Setting | Effect |
|---|---|
| `PLUMB_GATE=off` | the hook allows everything |
| `PLUMB_GATE_MODE=ask` | asks you instead of denying |

Set them in the `env` block of your settings.

## Use it with a deny rule

Hooks and deny rules fail in different places, so use both. Add this to `~/.claude/settings.json`:

```json
{ "permissions": { "deny": ["Read(**/_archive/**)", "Edit(**/_archive/**)"] } }
```

## Limits

- **It is not airtight.** Grep and Glob are not default tools on Linux and macOS, so searches arrive as shell commands, and shell parsing is a heuristic. Quoting tricks, `$(...)`, variables, `cd` into an archive and scripts that open files themselves are not caught. The deny rule and the sandbox are the stronger layers.
- A file is checked when a tool names it. `grep -r pattern /some/other/dir` with an archive inside is only caught if that directory holds a `_archive` or `.archive` folder directly or is a parent of an indexed path.
- On an internal error the hook allows the call, so a bug cannot lock you out of a session.
- A tagged-stale check reads the first 800 bytes of the file.
- A `SessionStart` line tells the agent the gate is on, so it does not thrash when a read is refused.

## Tests

```bash
node --test "mods/plumb-gate/test/*.test.mjs"
```

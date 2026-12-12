# plumb-memory

Checks Claude's saved project memory against the code, and archives entries that point at things that are gone. Nothing is deleted, and the memory folder is backed up first.

## Install

```bash
claude plugin install plumb-memory@claude-armory
```

## Use

Type `/plumb-memory:prune` in the project. It only runs when you type it.

| Phase | What happens |
|---|---|
| 1. Audit | `audit.mjs` reads the project's memory folder (`~/.claude/projects/<project>/memory/`) and, for each entry, lists the files and code identifiers it names in backticks that no longer exist in the project. It also lists entries missing from `MEMORY.md` (orphans) and index lines whose file is gone |
| 2. Judge | Claude reads each flagged entry and decides: just moved (suggest an edit), no longer true (archive candidate), or cannot tell |
| 3. Archive | you choose; `archive.mjs` dry-runs the list, then `--apply` copies the whole memory folder to `memory-backup-<date>/`, moves the entries to `memory/_archive/<date>/`, removes their lines from `MEMORY.md`, and writes a `MANIFEST.md` with those lines |

To undo an archive, move the file back and add its index line from the manifest, or restore from the backup folder.

## What holds it report-only

A hook scoped to the skill denies file writes and limits the shell to the skill's two scripts. An `archive.mjs --apply` call is set to **ask**, so you see the exact command before anything moves. If the hook cannot read a call it denies it. With [plumb-gate](../plumb-gate) installed, the `_archive` folder inside memory is kept out of later sessions.

## Limits

- Only `project` and `reference` entries are checked against the code. `user` and `feedback` entries describe you and how you work, so they are never flagged.
- A check can only find what an entry names in backticks. An entry that says something wrong without naming a file or identifier is not caught.
- A dead path is often a rename, not a wrong memory; the judge step exists for that.
- Identifier checks use `git grep` (or a bounded file walk outside git) and match text, so a common name can match by accident.
- Whether pruning memory improves agent behaviour has not been measured; Anthropic's docs recommend keeping memory short and free of contradictions, and this follows that advice.
- Claude Code may already offer its own memory consolidation. Check your version before relying on this.

## Tests

```bash
node --test "mods/plumb-memory/test/*.test.mjs"
```

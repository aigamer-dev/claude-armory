---
name: prune
description: Check Claude's saved project memory against the current code and archive entries that point at things that are gone. Report-only until the user approves; backs up the memory folder first. Use when the user asks to prune, audit or clean up memory.
disable-model-invocation: true
hooks:
  PreToolUse:
    - matcher: "Bash|Write|Edit|MultiEdit|NotebookEdit"
      hooks:
        - type: command
          command: "node \"${CLAUDE_PLUGIN_ROOT}/skills/prune/guard.mjs\""
---

# Prune: check saved memory against the code

You are in report-only mode. A guard blocks file writes and limits the shell to this skill's two scripts. Nothing is deleted: "archive" moves an entry into `memory/_archive/<date>/` after the whole memory folder is backed up.

## Phase 1: audit (read-only)

```bash
node "${CLAUDE_SKILL_DIR}/audit.mjs" --project .
```

For each entry it lists the files and identifiers the entry names in backticks that no longer exist in the project (`deadPaths`, `deadIdents`), its age, and whether the index lists it. `user` and `feedback` entries are never flagged: they are about the person, not the code. Also report `orphans` (entries missing from `MEMORY.md`) and `danglingIndex` (index lines whose file is gone).

## Phase 2: judge

Read each flagged entry. A dead path can be a rename, so look for where the thing moved before calling the entry wrong. For each flagged entry say: still true and just moved (suggest an edit, do not make it), no longer true (archive candidate), or cannot tell. Show the evidence.

## Phase 3: archive, only with approval

Ask the user, with AskUserQuestion, which candidates to archive (offer "all candidates", "let me pick", "none"). Dry-run the exact list:

```bash
node "${CLAUDE_SKILL_DIR}/archive.mjs" --project . --reason "<why>" one.md two.md
```

Show the output, then run the same command with `--apply`. That call asks the user for approval; approve only the agreed list. Afterwards tell them where the backup and the manifest are.

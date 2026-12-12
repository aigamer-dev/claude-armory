---
name: sweep
description: Find outdated notes, plans and docs in this project, check them against the code and git history, and archive only what the user approves. Report-only until approval. Use when the user asks to sweep, clean up or check notes and docs for staleness.
disable-model-invocation: true
hooks:
  PreToolUse:
    - matcher: "Bash|Write|Edit|MultiEdit|NotebookEdit"
      hooks:
        - type: command
          command: "node \"${CLAUDE_PLUGIN_ROOT}/skills/sweep/guard.mjs\""
---

# Sweep: find outdated notes, report, archive on approval

You are in report-only mode. A guard blocks file writes and limits the shell to this skill's scripts and read-only git. Nothing is deleted at any point; "archive" means moving a file into `_archive/<date>/` with a manifest.

## Phase 1: scan (read-only)

```bash
node "${CLAUDE_SKILL_DIR}/scan.mjs" .
```

It lists documents with evidence: references to files that no longer exist, referenced files changed after the document, a `status:` tag, ticket-style TODOs, and age. Stale references are usually few, so an empty or short list is a normal result: say so.

## Phase 2: check (read-only, by the checker agent)

For the top flagged documents (at most 8 at a time), start one `plumb-sweep:sweep-checker` agent per document. Give it only the document path, 3 to 6 concrete claims from it, and the scan's evidence for it. Do not give it your opinion or the other documents. Run them in parallel.

## Phase 3: report

Write one table: document, evidence (path:line or git date), checker verdict (KEEP, UPDATE, ARCHIVE-CANDIDATE) and a one-line reason. Say what you did not check. Do not move anything yet.

## Phase 4: archive, only with approval

Ask the user, with AskUserQuestion, which ARCHIVE-CANDIDATE documents to archive; offer "archive all candidates", "let me pick", and "none". Then dry-run the exact list:

```bash
node "${CLAUDE_SKILL_DIR}/archive.mjs" --reason "swept <date>: <why>" path/one.md path/two.md
```

Show the dry-run output, then run the same command with `--apply`. That call asks the user for approval in the terminal; approve only the list they agreed to. Afterwards tell them the archive folder, the manifest, and that a move back restores a file.

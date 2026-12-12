# plumb-sweep

Finds outdated notes and plans, checks them against the code and git history, and archives only what you approve. Nothing is ever deleted.

## Install

```bash
claude plugin install plumb-sweep@claude-armory
```

## Use

Type `/plumb-sweep:sweep` in the project you want checked. It only runs when you type it.

| Phase | What happens |
|---|---|
| 1. Scan | `scan.mjs` lists Markdown and text documents with evidence: references to files that no longer exist, referenced files changed after the document, a `status: stale` style tag, ticket-style `TODO(...)` mentions, and age |
| 2. Check | one read-only `sweep-checker` agent per flagged document verifies 3 to 6 claims against the code and returns verified, refuted or cannot-tell with `path:line` evidence |
| 3. Report | a table of document, evidence and verdict (`KEEP`, `UPDATE`, `ARCHIVE-CANDIDATE`) |
| 4. Archive | you choose; `archive.mjs` dry-runs the exact list, then `--apply` moves the files to `_archive/<date>/` with a `MANIFEST.md` and records them in the shared `archive.json`, which [plumb-gate](../plumb-gate) and [plumb-trace](../plumb-trace) read |

To undo, move a file back to its original path (the manifest lists it).

## What holds it report-only

A hook scoped to the skill denies `Write`, `Edit`, `MultiEdit` and `NotebookEdit`, and limits the shell to this plugin's two scripts, read-only git (`log`, `show`, `diff`, `status`, `blame`, `ls-files`, `rev-parse`, `rev-list`, `shortlog`), `ls`, `wc` and `pwd`. Redirects and command substitution are refused. An `archive.mjs --apply` call is set to **ask**, so the terminal shows you the exact command before any file moves. If the hook cannot read a call, it denies it.

The checker agent has only `Read`, `Grep` and `Glob`.

## Limits

- The scan is a heuristic. It finds documents that point at things that are gone or changed; it cannot tell that a plan is obsolete when its references still exist.
- Expect little: a study of 356 repositories found 1.27% of verified references in AI config files were stale. An empty list is a valid result, and the skill says so.
- Google's version of this recipe (agents that confirm before deleting, humans who approve) was accepted over 95% of the time, but no measurement shows that cleanup reduces agent distraction.
- A checker's verdicts are model judgments. Read the evidence lines before approving.
- The guard covers the skill while it runs. The checker agents are not covered by the skill hook, which is why they are given read-only tools.
- Only documents are scanned (`.md`, `.mdx`, `.markdown`, `.txt`); `README`, `CHANGELOG`, `LICENSE`, `CONTRIBUTING`, `SECURITY`, `AGENTS` and `CLAUDE` files are skipped.

## Tests

```bash
node --test "mods/plumb-sweep/test/*.test.mjs"
```

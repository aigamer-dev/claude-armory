# plumb-codewins

Agents obey stale written instructions over the code in front of them. This plugin adds one rule at the start of every session: **the code is the source of truth, and every place a doc, plan or note disagrees with it is named in the reply.**

## Install

```bash
claude plugin install plumb-codewins@claude-armory
```

## What it does

A `SessionStart` hook adds this rule to the session context (on startup, resume, clear and compact):

> the code is the source of truth, not the written word about it. When a doc, plan, note, CLAUDE.md/AGENTS.md line, TODO or comment disagrees with the code, follow the code, and in your reply name each disagreement (the file, what it says, what the code does). Do not rewrite the doc unless asked; report it so the owner can decide.

The reply-side report doubles as a staleness detector: the disagreements it lists are what [plumb-sweep](../plumb-sweep) goes looking for.

## Evidence and limits

- The only direct evidence is one preprint (arXiv 2610.30571): on synthetic Python projects, agents followed a stale instruction file in 90.1% of choices, and one sentence in the user-level instructions moved them to following the code in 91.4%. It is a single study, one language, not replicated here.
- This is advice to the model, not a block. Only hooks that deny calls (see [plumb-gate](../plumb-gate)) enforce.
- The rule is added as context, so it costs a few tokens per session start.

## Works with the others

Writes a heartbeat and one `rule.injected` event to the shared folder (`~/.claude/armory`, or `$ARMORY_DIR`). It needs nothing from it and works alone if the folder cannot be written.

## Tests

```bash
node --test "mods/plumb-codewins/test/*.test.mjs"
```

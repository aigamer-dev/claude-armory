---
name: trace-report
description: Print what the tools did this session and which calls look like detours (reads of archived or stale-tagged files, edits outside the project). Use when the user asks for a trace, detour or session activity report.
disable-model-invocation: true
allowed-tools: Bash(node *)
---

Run the report and show its output as is. Add a one-line reading of it, and say that flags are heuristics.

```bash
node "${CLAUDE_SKILL_DIR}/report.mjs" --hours 24
```

To limit it to one session, add `--session <session id>`.

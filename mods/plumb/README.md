# plumb

Keeps an agent plumb with the code: it follows the code, stays out of old notes, and stays inside the files you named. This is the bundle: one install that enables the six plumb plugins, each of which also works alone.

```bash
claude plugin install plumb@claude-armory
```

| Plugin | Does | Enforced by |
|---|---|---|
| [plumb-codewins](../plumb-codewins) | rule: the code is the source of truth; every doc/code conflict is reported | advice (context) |
| [plumb-trace](../plumb-trace) | logs tool calls, flags detours, prints a report | observes only |
| [plumb-gate](../plumb-gate) | blocks reads and edits of archived and stale-tagged files | hook (partly airtight) |
| [plumb-sweep](../plumb-sweep) | finds outdated notes, checks them, archives what you approve | skill + hook |
| [plumb-scope](../plumb-scope) | stops edits outside a scope you declare | hook (file tools only) |
| [plumb-memory](../plumb-memory) | checks saved memory against the code, archives on approval | skill + hook |

## How they cooperate

They share a small local folder, `~/.claude/armory` (or `$ARMORY_DIR`), that holds an event log, a heartbeat per plugin and an index of archived files. It stores paths and kinds, never file contents or prompts. Nothing leaves your machine.

| Together | Effect |
|---|---|
| sweep + gate + trace | a file sweep archives is listed in the index; gate blocks it and trace flags any attempt |
| memory + gate | archived memory entries are kept out of later sessions |
| scope + codewins | the agent is told the scope and the source-of-truth rule at session start |

Each plugin works alone and tolerates the folder being missing or unwritable.

## Honest status

Only the code-wins rule has direct evidence behind it (one preprint). The rest are sensible mechanisms that nobody has measured, which is why trace exists: install it first, and compare detours before and after you add the others. Where a mechanism is partly airtight, its README says where it leaks.

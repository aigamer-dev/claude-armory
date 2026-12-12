#!/usr/bin/env node
// Print a report of this plugin's events: calls by tool and every flagged detour.
import { readEvents } from '../../hooks/armory-bus.mjs'

export function summarize(events) {
  const tools = new Map()
  const detours = []
  let calls = 0
  for (const e of events) {
    if (e.kind === 'tool') {
      calls++
      const name = (e.detail || 'unknown').split(':')[0]
      tools.set(name, (tools.get(name) || 0) + 1)
    } else if (e.kind?.startsWith('detour.')) {
      detours.push(e)
    }
  }
  return { calls, tools: [...tools.entries()].sort((a, b) => b[1] - a[1]), detours }
}

export function render({ calls, tools, detours }) {
  const lines = [`Tool calls: ${calls}`, ...tools.map(([n, c]) => `  ${n}: ${c}`)]
  lines.push(`Flagged detours: ${detours.length}`)
  for (const d of detours) lines.push(`  ${new Date(d.ts).toISOString()} ${d.kind} ${d.path ?? ''} (${d.detail ?? ''})`)
  if (!detours.length) lines.push('  none flagged (a flag is a heuristic, not proof of a detour)')
  return lines.join('\n')
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2)
  const at = args.indexOf('--session')
  const session = at >= 0 ? args[at + 1] : undefined
  const hours = Number(args[args.indexOf('--hours') + 1]) || 24
  let events = readEvents({ plugin: 'plumb-trace', since: Date.now() - hours * 3600_000 })
  if (session) events = events.filter((e) => e.session === session)
  console.log(render(summarize(events)))
}

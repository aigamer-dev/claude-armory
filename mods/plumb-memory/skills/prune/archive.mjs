#!/usr/bin/env node
// Archive approved memory entries: a dry run by default; --apply backs up the folder and moves them.
//   node archive.mjs [--project DIR] [--dir MEMORY_DIR] [--reason TEXT] [--apply] <entry.md>...
import path from 'node:path'
import { apply, memoryDirFor, plan } from './memory-lib.mjs'

const args = process.argv.slice(2)
const take = (f) => {
  const i = args.indexOf(f)
  return i < 0 ? undefined : args.splice(i, 2)[1]
}
const project = path.resolve(take('--project') || process.cwd())
const memDir = path.resolve(take('--dir') || memoryDirFor(project))
const reason = take('--reason') || ''
const doApply = args.includes('--apply')
const names = args.filter((a) => !a.startsWith('--'))
if (!names.length) {
  console.error('usage: archive.mjs [--project DIR] [--dir MEMORY_DIR] [--reason TEXT] [--apply] <entry.md>...')
  process.exit(2)
}
const p = plan(memDir, names)
for (const r of p.refused) console.log(`refused  ${r.file}: ${r.why}`)
for (const m of p.moves) console.log(`${doApply ? 'moving ' : 'would move'} ${m.file} -> _archive/`)
if (doApply && p.moves.length) {
  const r = apply(memDir, p, { reason })
  console.log(`archived ${r.moved} entr${r.moved === 1 ? 'y' : 'ies'}; backup of the folder at ${r.backup}; ${r.removedIndexLines} index line(s) removed; nothing was deleted`)
} else if (!doApply) {
  console.log('dry run: nothing moved. Re-run with --apply after the user approves this exact list.')
}

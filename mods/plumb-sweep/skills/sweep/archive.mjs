#!/usr/bin/env node
// Archive approved files: a dry run by default; --apply moves them. Never deletes.
//   node archive.mjs [--root DIR] [--reason TEXT] [--apply] <file>...
import path from 'node:path'
import { addArchive } from '../../hooks/armory-bus.mjs'
import { apply, plan } from './archive-lib.mjs'

const args = process.argv.slice(2)
const take = (flag) => {
  const i = args.indexOf(flag)
  if (i < 0) return undefined
  return args.splice(i, 2)[1]
}
const root = path.resolve(take('--root') || process.cwd())
const reason = take('--reason') || ''
const doApply = args.includes('--apply')
const files = args.filter((a) => !a.startsWith('--'))
if (!files.length) {
  console.error('usage: archive.mjs [--root DIR] [--reason TEXT] [--apply] <file>...')
  process.exit(2)
}
const { moves, refused, dir } = plan(root, files)
for (const r of refused) console.log(`refused  ${r.file}: ${r.why}`)
for (const m of moves) console.log(`${doApply ? 'moving ' : 'would move'} ${m.rel} -> ${path.relative(root, m.to)}`)
if (doApply && moves.length) {
  const done = apply(moves, dir, { reason })
  addArchive(done.map((m) => ({ path: m.to, reason })))
  console.log(`archived ${done.length} file(s); manifest written; nothing was deleted`)
} else if (!doApply) {
  console.log('dry run: nothing moved. Re-run with --apply after the user approves this exact list.')
}

#!/usr/bin/env node
// Set, show or clear the scope of the current project.
//   node scope.mjs set [--deny] [--note TEXT] <pattern>...
//   node scope.mjs show | clear
import fs from 'node:fs'
import path from 'node:path'
import { SCOPE_FILE, parseScope } from '../../hooks/scope-lib.mjs'

const [cmd, ...rest] = process.argv.slice(2)
const file = path.join(process.cwd(), SCOPE_FILE)
if (cmd === 'set') {
  const args = [...rest]
  const mode = args.includes('--deny') ? 'deny' : 'ask'
  const ni = args.indexOf('--note')
  const note = ni >= 0 ? args.splice(ni, 2)[1] : ''
  const allow = args.filter((a) => !a.startsWith('--'))
  if (!allow.length) {
    console.error('give at least one path pattern, for example src/auth/** tests/auth/**')
    process.exit(2)
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify({ allow, mode, note }, null, 2) + '\n')
  console.log(`scope set (${mode}): ${allow.join(', ')}`)
} else if (cmd === 'show') {
  if (!fs.existsSync(file)) console.log('no scope is set here; edits are not limited')
  else console.log(JSON.stringify(parseScope(fs.readFileSync(file, 'utf8')), null, 2))
} else if (cmd === 'clear') {
  if (fs.existsSync(file)) fs.rmSync(file)
  console.log('scope cleared')
} else {
  console.error('usage: scope.mjs set [--deny] [--note TEXT] <pattern>... | show | clear')
  process.exit(2)
}

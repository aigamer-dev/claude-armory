#!/usr/bin/env node
// Read-only: list documents that look outdated, with the evidence for each.
import path from 'node:path'
import { scan } from './scan-lib.mjs'

const args = process.argv.slice(2)
const root = path.resolve(args.find((a) => !a.startsWith('--')) || process.cwd())
const days = args.indexOf('--stale-days')
console.log(JSON.stringify(scan(root, { staleDays: days >= 0 ? Number(args[days + 1]) || 60 : 60 }), null, 2))

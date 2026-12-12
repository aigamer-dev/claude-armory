#!/usr/bin/env node
// Read-only: check each memory entry's file and identifier claims against the project.
//   node audit.mjs [--project DIR] [--dir MEMORY_DIR]
import path from 'node:path'
import { audit, memoryDirFor } from './memory-lib.mjs'

const args = process.argv.slice(2)
const val = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined)
const project = path.resolve(val('--project') || process.cwd())
const memDir = path.resolve(val('--dir') || memoryDirFor(project))
const r = audit(memDir, project)
console.log(JSON.stringify({ ...r, flagged: r.entries.filter((e) => e.score > 0).map((e) => e.file) }, null, 2))

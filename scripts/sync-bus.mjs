// Copy shared/armory-bus.mjs into every plugin that vendors it.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const src = path.join(root, 'shared', 'armory-bus.mjs')
for (const name of fs.readdirSync(path.join(root, 'mods'))) {
  const hooks = path.join(root, 'mods', name, 'hooks')
  if (!name.startsWith('plumb-') || !fs.existsSync(hooks)) continue
  fs.copyFileSync(src, path.join(hooks, 'armory-bus.mjs'))
  console.log(`synced ${name}`)
}

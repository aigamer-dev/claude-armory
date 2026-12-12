/**
 * /plumb-memory:prune is report-only until the user approves: no file writes, the shell limited
 * to this skill's two scripts, and an --apply run asks the user first.
 */
const SCRIPT = /^node\s+"?([^"\s]*\/skills\/prune\/(audit|archive)\.mjs)"?(\s|$)/

export function decide({ tool, input }) {
  const deny = (why) => ({ decision: 'deny', reason: `plumb-memory is report-only: ${why}. Report it; the user approves any move.` })
  if (tool !== 'Bash') return deny(`${tool} would change files`)
  const command = typeof input?.command === 'string' ? input.command : ''
  if (!command.trim()) return { decision: 'allow' }
  if (/[`<>]|\$\(/.test(command)) return deny('redirects and command substitution are not allowed')
  for (const seg of command.split(/&&|\|\||[;|\n]/).map((s) => s.trim()).filter(Boolean)) {
    const m = SCRIPT.exec(seg)
    if (!m) return deny(`\`${seg.split(/\s+/)[0]}\` is not one of this skill's scripts`)
    if (m[2] === 'archive' && /(^|\s)--apply(\s|$)/.test(seg)) {
      return { decision: 'ask', reason: 'plumb-memory wants to archive the memory entries listed in this command (after backing up the folder). Approve only the exact list you agreed to.' }
    }
  }
  return { decision: 'allow' }
}

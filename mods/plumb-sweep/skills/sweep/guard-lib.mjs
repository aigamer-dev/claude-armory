/**
 * The sweep skill is report-only until the user approves. This decides each tool call
 * made while the skill is active: file writes are denied, and the shell is limited to
 * this plugin's scripts and read-only git. An --apply run needs the user's approval.
 */
const READ_ONLY_GIT = new Set(['log', 'show', 'diff', 'status', 'blame', 'ls-files', 'rev-parse', 'rev-list', 'shortlog'])
const PLAIN = new Set(['ls', 'wc', 'pwd'])
const SCRIPT = /^node\s+"?([^"\s]*\/skills\/sweep\/(scan|archive)\.mjs)"?(\s|$)/

export function words(segment) {
  const out = []
  const re = /"((?:\\.|[^"\\])*)"|'([^']*)'|(\S+)/g
  let m
  while ((m = re.exec(segment))) out.push(m[1] ?? m[2] ?? m[3])
  return out
}

/** The git subcommand, skipping options and the value of -C. */
function gitSub(w) {
  for (let i = 1; i < w.length; i++) {
    if (w[i] === '-C') i++
    else if (!w[i].startsWith('-')) return w[i]
  }
  return ''
}

export function decide({ tool, input }) {
  const deny = (why) => ({ decision: 'deny', reason: `plumb-sweep is report-only: ${why}. Report it; the user approves any move.` })
  if (tool !== 'Bash') return deny(`${tool} would change files`)
  const command = typeof input?.command === 'string' ? input.command : ''
  if (!command.trim()) return { decision: 'allow' }
  if (/[`<>]|\$\(/.test(command)) return deny('redirects and command substitution are not allowed')
  for (const seg of command.split(/&&|\|\||[;|\n]/).map((s) => s.trim()).filter(Boolean)) {
    const script = SCRIPT.exec(seg)
    if (script) {
      if (script[2] === 'archive' && /(^|\s)--apply(\s|$)/.test(seg)) return { decision: 'ask', reason: 'plumb-sweep wants to move the files listed in this command into _archive. Approve only the exact list you agreed to.' }
      continue
    }
    const w = words(seg)
    if (w[0] === 'git' && READ_ONLY_GIT.has(gitSub(w))) continue
    if (PLAIN.has(w[0])) continue
    return deny(`\`${w[0] || seg}\` is not on the allowed list (this plugin's scripts, read-only git, ls, wc, pwd)`)
  }
  return { decision: 'allow' }
}

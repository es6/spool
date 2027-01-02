const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

// Codex discovers the main checkout's project layer even from a linked worktree.
const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
  cwd: __dirname,
  encoding: 'utf8',
}).trim()
const folder = path.resolve(common, '..', '.codex')
const file = path.join(folder, 'hooks.json')
const config = fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  : {}
const command = `node -e "const file=require('node:child_process').execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim()+'/.codex/verify-web.cjs';if(require('node:fs').existsSync(file))require(file)"`
config.hooks ??= {}
let changed = false
for (const [event, timeout, statusMessage] of [
  ['UserPromptSubmit', 15, 'Recording Spool frontend state'],
  ['Stop', 600, 'Verifying Spool frontend changes'],
]) {
  const groups = (config.hooks[event] ??= [])
  if (groups.some((group) => group.hooks.some((hook) => hook.command === command))) {
    continue
  }
  groups.push({ hooks: [{ type: 'command', command, timeout, statusMessage }] })
  changed = true
}
if (changed) {
  fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(file, JSON.stringify(config, null, 2) + '\n')
}
console.log('Review the two Spool entries with /hooks in Codex:', file)

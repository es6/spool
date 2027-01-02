const { test } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const fixture = (t, { hang = false } = {}) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'spool-hook-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const web = path.join(root, 'apps/web')
  fs.mkdirSync(web, { recursive: true })
  fs.mkdirSync(path.join(root, '.codex'))
  for (const file of ['verify-web.cjs', 'install-web-hooks.cjs']) {
    fs.copyFileSync(path.join(__dirname, file), path.join(root, '.codex', file))
  }
  if (hang) {
    const script = path.join(root, '.codex/verify-web.cjs')
    fs.writeFileSync(script, fs.readFileSync(script, 'utf8').replace('570_000', '1500'))
  }
  const git = (...args) => execFileSync('git', args, { cwd: root })
  git('init', '-q')
  const config = path.join(root, '.codex/hooks.json')
  fs.writeFileSync(
    config,
    JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'existing' }] }] } }),
  )
  for (let i = 0; i < 2; i++) {
    execFileSync(process.execPath, ['.codex/install-web-hooks.cjs'], { cwd: root })
  }
  const { hooks } = JSON.parse(fs.readFileSync(config, 'utf8'))
  assert.equal(hooks.Stop.length, 2)
  assert.equal(hooks.Stop[0].hooks[0].command, 'existing')
  assert.equal(hooks.UserPromptSubmit.length, 1)
  fs.writeFileSync(
    path.join(root, 'web.ps1'),
    `
    if ($args[0] -ne 'check') { exit 1 }
    Add-Content 'runs' 'run'
    if (Test-Path 'hang') {
      powershell.exe -NoProfile -Command 'Start-Sleep -Seconds 20'
    }
    if (Test-Path 'fail') {
      Write-Output 'Web task test:ui failed.'
      Write-Output '  1) tests/example.spec.ts:15:2 sensitive output'
      exit 1
    }
  `,
  )
  const invoke = (event, turn = '1', again = false) =>
    JSON.parse(
      execFileSync(hooks[event].at(-1).hooks[0].command, {
        cwd: web,
        shell: true,
        encoding: 'utf8',
        input: JSON.stringify({
          hook_event_name: event,
          session_id: 'test',
          turn_id: turn,
          stop_hook_active: again,
        }),
      }),
    )
  const runs = () =>
    fs.existsSync(path.join(root, 'runs'))
      ? fs.readFileSync(path.join(root, 'runs'), 'utf8').trim().split('\n').length
      : 0
  return {
    git,
    invoke,
    runs,
    write: (file, value) => fs.writeFileSync(path.join(root, file), value),
  }
}

test('skips pre-existing edits, detects staged changes and rechecks edits after a pass', (t) => {
  const { invoke, runs, write, git } = fixture(t)
  write('apps/web/a.ts', 'before')
  invoke('UserPromptSubmit')
  write('notes', 'other')
  assert.deepEqual(invoke('Stop'), {})
  assert.equal(runs(), 0)
  write('apps/web/a.ts', 'after')
  git('add', 'apps/web/a.ts')
  invoke('UserPromptSubmit')
  assert.deepEqual(invoke('Stop'), {})
  assert.equal(runs(), 1)
  invoke('Stop', '1', true)
  assert.equal(runs(), 1)
  write('apps/web/b.ts', 'new')
  invoke('Stop', '1', true)
  assert.equal(runs(), 2)
})

test('failures continue the agent with locations only, bound retries and reset on a new prompt', (t) => {
  const { invoke, runs, write } = fixture(t)
  assert.match(invoke('Stop').systemMessage, /no baseline/)
  invoke('UserPromptSubmit')
  write('fail', 'yes')
  write('apps/web/new.ts', 'new')
  for (let i = 0; i < 3; i++) {
    const reply = invoke('Stop', '1', i > 0)
    assert.equal(reply.decision, 'block')
    assert.match(reply.reason, /test:ui tests\/example.spec.ts:15:2/)
    assert.doesNotMatch(reply.reason, /sensitive/)
  }
  write('apps/web/new.ts', 'edit after the limit')
  assert.match(invoke('Stop', '1', true).systemMessage, /unresolved/)
  assert.equal(runs(), 3)
  invoke('UserPromptSubmit', '2')
  assert.match(invoke('Stop', '2').systemMessage, /previously failed/)
  write('apps/web/new.ts', 'another edit')
  assert.equal(invoke('Stop', '2').decision, 'block')
})

test('the verifier ends a hung Windows check and reports the timeout', (t) => {
  const { invoke, write } = fixture(t, { hang: true })
  invoke('UserPromptSubmit')
  write('apps/web/new.ts', 'edit')
  write('hang', 'true')
  const before = Date.now()
  const reply = invoke('Stop')
  assert.equal(reply.decision, 'block')
  assert.match(reply.reason, /timed out/)
  assert.ok(Date.now() - before < 15000)
})

const { execFileSync, spawn } = require('node:child_process')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..')
const MAX_CHECKS = 3
const CHECK_TIMEOUT_MS = 570_000
const git = (...args) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', windowsHide: true })

// Snapshot actual contents, including edits committed or staged during this turn.
const fingerprint = () => {
  const files = git(
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
    '--',
    'apps/web',
    'web.ps1',
  )
  const hash = createHash('sha256')
  for (const name of [...new Set(files.split('\0'))].sort()) {
    if (!name) {
      continue
    }
    const file = path.join(ROOT, name)
    const stat = fs.lstatSync(file, { throwIfNoEntry: false })
    if (!stat?.isFile()) {
      continue
    }
    hash
      .update(name)
      .update('\0')
      .update(String(stat.size))
      .update('\0')
      .update(fs.readFileSync(file))
  }
  return hash.digest('hex')
}

const check = async () => {
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-File', 'web.ps1', 'check'],
    { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
  )
  let log = ''
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8')
    stream.on('data', (chunk) => {
      log = (log + chunk).slice(-256 * 1024)
    })
  }
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      try {
        execFileSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
          windowsHide: true,
          timeout: 10000,
          stdio: 'ignore',
        })
      } catch {
        child.kill()
      }
    }
    child.stdout.destroy()
    child.stderr.destroy()
  }, CHECK_TIMEOUT_MS)
  const status = await new Promise((resolve) => {
    child.once('error', () => resolve(null))
    child.once('close', resolve)
  })
  clearTimeout(timer)
  if (timedOut) {
    return 'web verification timed out'
  }
  if (status === 0) {
    return null
  }
  // Don't turn arbitrary terminal output or application data into model instructions.
  const stage =
    log.match(/Web task (hooks|format:check|lint|build|test:ui) failed/)?.[1] ?? 'web verification'
  const failures = [
    ...log.matchAll(/^\s*(?:\d+\)|[x✘])\s+(?:\d+\s+)?(tests[\\/][\w./\\-]+\.spec\.ts:\d+:\d+)/gm),
  ]
  const locations = [...new Set(failures.map((match) => match[1]))].slice(0, 6)
  return [stage, ...locations].join(' ')
}

const run = async (event) => {
  if (!event.session_id || !event.turn_id) {
    throw new Error('Missing hook identity')
  }
  const key = createHash('sha256').update(event.session_id).digest('hex')
  const directory = git('rev-parse', '--absolute-git-dir').trim()
  const file = path.join(directory, 'spool-ui-' + key + '.json')
  const save = (state) => fs.writeFileSync(file, JSON.stringify(state), { mode: 0o600 })
  const state = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null

  if (event.hook_event_name === 'UserPromptSubmit') {
    if (state?.turn !== event.turn_id) {
      const before = fingerprint()
      save({
        turn: event.turn_id,
        before,
        checks: 0,
        failed: state?.failed === before ? before : undefined,
      })
    }
    return {}
  }
  if (event.hook_event_name !== 'Stop') {
    return {}
  }
  if (!state || (state.turn !== event.turn_id && !event.stop_hook_active)) {
    return {
      systemMessage:
        'Spool has no baseline for this turn. Check trust for both project hooks and run web.ps1 check manually if needed.',
    }
  }
  const current = fingerprint()
  if (current === state.failed && state.checks === 0) {
    return {
      systemMessage:
        'Spool frontend verification previously failed or did not finish on these unchanged files. Run web.ps1 check before claiming success.',
    }
  }
  if (current === state.before || current === state.passed) {
    return {}
  }
  if (state.checks >= MAX_CHECKS) {
    save({ ...state, failed: current })
    return {
      systemMessage:
        'Spool frontend verification remains unresolved. Automatic retries stopped after three checks.',
    }
  }
  state.checks++
  // An interrupted process must also leave evidence for the next prompt.
  save({ ...state, failed: current })
  const failure = await check()
  const after = fingerprint()
  if (!failure && after === current) {
    save({ ...state, passed: current, failed: undefined })
    return {}
  }
  save({ ...state, failed: after })
  const reason = failure ? 'Failed: ' + failure : 'Web files changed while verification ran.'
  const next =
    state.checks < MAX_CHECKS
      ? 'Inspect the failure and apps/web/test-results/frontend. Fix the cause within scope. Preserve approved references and tests. The next Stop will check again.'
      : 'The automatic check limit is reached. Report the unresolved failure and do not claim success.'
  return {
    decision: 'block',
    reason: 'Spool frontend check ' + state.checks + '/' + MAX_CHECKS + '. ' + reason + ' ' + next,
  }
}

const main = async () => {
  const event = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, ''))
  console.log(JSON.stringify(await run(event)))
}

main().catch(() => {
  console.log(
    JSON.stringify({
      systemMessage:
        'Spool could not run the verification hook. Check project setup and run web.ps1 check manually.',
    }),
  )
})

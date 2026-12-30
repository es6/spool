# Spool frontend verification

This is a synchronous Codex command hook for local Windows development. It does not install a service, create another agent, change Git hooks or run on a timer. Other providers and editors still need their own checks. GitHub CI remains independent.

## Installation and trust

1. Install the [web prerequisites](../README.md#run-locally). The hook itself needs Node and Git on PATH. Run `node .codex/install-web-hooks.cjs` from the project root. Running it again skips identical commands.
2. Review the two Spool entries in the main checkout's `.codex/hooks.json`, the [verifier](verify-web.cjs) and [web launcher](../web.ps1). The installer appends to the local project configuration, preserving other entries. It never grants trust. A linked worktree can load its configuration from the main checkout. The command finds the active worktree with Git and does nothing if it has no verifier.
3. In Codex CLI, open `/hooks` from this repository. In the Codex app use Settings → Hooks. Review and trust **Recording Spool frontend state** and **Verifying Spool frontend changes**. Start a fresh session. Changed registrations can need review again. See [Codex hook trust and execution](https://developers.openai.com/codex/hooks/).

Only use trusted checkouts. The command runs the current checkout's scripts, dependencies and tests with the hook process's permissions. Trust in a launcher does not certify future changes to the files it runs. Disable the two entries before opening untrusted code.

## One turn

- **UserPromptSubmit** records a content fingerprint of regular Git-tracked and non-ignored untracked files under `apps/web` plus `web.ps1`. Changing branches, staging or committing without changing those contents does not trigger a check. Changes made by another tool in the same checkout can trigger it. Pre-existing work is included in the baseline, not attributed to this turn.
- **Stop** compares the current files when the main Codex agent tries to finish. An unchanged or already-passed snapshot returns immediately. A changed one runs `powershell.exe -NoProfile -NonInteractive -File web.ps1 check`. This includes formatting, lint, types, build, the Chrome UI journeys and the [approved player comparisons](../apps/web/tests/player.prototype.spec.ts). It is separate from the longer `.\web.ps1 test` playback suite. A manual check does not seed the hook cache.
- A successful check only counts if the files stayed unchanged during the run. Otherwise the hook returns `decision: block` with the check stage and up to six test locations when available. Codex continues the same agent with that feedback. The agent owns diagnosis and edits. The hook cannot decide whether a design looks right, update references or fix code.
- At most three check runs per turn. After the third failure the feedback calls for an explicit failure report. Further stops on unresolved changes show a warning and let the agent finish. A new prompt starts a fresh baseline and keeps a warning for unchanged files whose last check failed or did not finish. A check that times out, a missing baseline, a disabled or untrusted hook, or a host that doesn't dispatch the events can leave work unverified. The launch timeouts are 15 seconds for the baseline and 600 seconds for Stop. The verifier requests termination of its own Windows process tree after 570 seconds to leave time for cleanup. Run the checks manually if verification is uncertain.

## Local data and removal

The verifier reads the event from standard input. It saves one small JSON file per session in the worktree Git directory, named `spool-ui-<session hash>.json`. It holds the turn ID, fingerprints and attempt count. It does not store prompts, assistant messages, source contents or raw test logs. Playwright keeps failure screenshots under `apps/web/test-results/frontend`.

The Windows check includes the isolated hook command tests. Run them separately with `node --test .codex/verify-web.test.cjs`. To disable, use the Codex hook controls. To uninstall, remove only the two groups invoking `verify-web.cjs` from the main checkout's local hook file. Leave other tools' hooks in place.

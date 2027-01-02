# Spool

Read [the run instructions](README.md) and the relevant sections of [the architecture](ARCHITECTURE.md) and [review guide](CONTRIBUTING.md). Distinguish working features from planned ones.

## Session handoffs

- Check the [roadmap](ROADMAP.md) for scope and the [design guide](DESIGN.md) for UI decisions. Retrieve only the relevant history when a decision is unclear.
- Keep related work, fixes and cohesive PR stacks together. Recommend a fresh session at major milestones, for independent reviews or when repeated compaction or lost decisions slow the work.
- At transitions, summarize changes, evidence, open questions and the next task. Launch a new top-level T3 thread with that handoff only when asked. Leave context and compaction settings unchanged.

## Playback priorities

- Optimize for fast starts and uninterrupted viewing first. Prefer a sustainable quality level over a stream that repeatedly stalls. Keep English captions synchronized to the chosen edition. Report missing or unverified captions honestly.
- Use the existing desktop and bounded, temporary buffering. Avoid permanent video storage. Keep the unauthenticated preview on loopback.
- Test startup failures separately from failures after the first frame. For recovery, check playback advances from the intended position, the edition stays the same and captions follow the media clock. Exclude intentional pauses and seeks from stall metrics.
- Use controlled media and failures. Report the device, network and sample size behind performance claims. Keep credentials, signed URLs and viewing history out of logs.

## Frontend verification loop

Immediately after implementing a web change, run `.\web.ps1 check`. The last step drives Chrome. Exercise the changed flow at desktop and phone widths, including hover, keyboard focus, pressed and failure states. Compare it with the approved prototype and add a repeatable check for any uncovered regression. Inspect failure screenshots in `apps/web/test-results`, fix the implementation and repeat the check until the journeys pass and the rendered comparison is clean. Keep the approved reference fixed. If the design is ambiguous or verification is blocked, report the exact gap.

## Review workflow

- Keep one behavior per PR. Aim for 500 changed lines including deletions when practical. Keep cohesive changes together and explain larger diffs. Report the raw total and isolate generated changes. Leave merging to the reviewer unless asked.
- Use the [review checklist](CONTRIBUTING.md#review-checklist-for-each-change) before handoff. Explain the current code before recommending a change. Use TypeScript or Java comparisons for unfamiliar Rust concepts. Include the failure a test protects against. Avoid unrelated rewrites.
- For explanations, use simple UML-style diagrams in Mermaid. Show one scenario per diagram. Separate the normal path from recovery when arrows would cross. Avoid ASCII diagrams.
- Include the [frontend conventions](CONTRIBUTING.md#frontend-conventions) in web briefs. Review readability, test design and correctness. Prefer a type, test or lint rule to another instruction here.
- Prefer GPT-6.3 Astra High for architecture, teaching and orchestration. For delegated frontend work use GPT-6.3 Astra Low for implementation and Claude Opus 5.6 High for independent review. For substantial changes use separate fresh Opus High sessions for correctness and maintainability. Verify model and effort in T3 and report unavailable choices.
- When asked to delegate in T3, give each worker a specific scope, constraints and acceptance test. Keep one writer per file. Ask for a brief report of changes, tests and remaining risks. Review the diff before proposing a PR. Keep small tasks in one thread.
- For Rust changes run `cargo fmt --check`, `cargo clippy --locked --all-targets -- -D warnings` and `cargo test --locked` in `apps/server`. For web changes run `.\web.ps1 check` from the root. Run `.\web.ps1 test` for playback or API changes. State which checks ran and what remains unverified.

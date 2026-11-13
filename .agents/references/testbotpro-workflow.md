# TestBotPro Black-Box Workflow

Use `npx testbotpro` as a keyless, spec-only test oracle for JavaScript and TypeScript changes. Derive claims strictly from user intent, written specs, plans, tickets, public types, and docstrings; never inspect implementation bodies to invent or weaken spec claims.

## Barrier check per harness

1. Run `npx testbotpro capabilities --harness claude-code` before generating tests.
2. When `cleanSubagent: true` (for example in Claude Code), spawn a fresh isolated subagent per request file and pass only that request JSON (`specText`, `facade`, `mode`, `importSpecifier`), never implementation files.
3. When `cleanSubagent: false` (or when running inline without an isolated subagent), tell the user explicitly that the barrier is advisory and pass `--confidence-cap 0.7` during `judge`.

## Keyless CLI pipeline (`spec` -> `plan` -> `requests` -> `judge` -> `classify` -> `report`)

Never set `ANTHROPIC_API_KEY` or call paid generation flags; run every step locally via `npx testbotpro`:

1. **`spec`:** Run `npx testbotpro spec --impl <abs-impl-path> --unit <exportName>` to draft public-contract claims from types and JSDoc, then write `<repo>/.testbotpro/specs/<unit>.md` (`## Acceptance criteria`, `## Must`, `## Must not`) and `<repo>/.testbotpro/targets.json` from stated intent.
2. **`plan`:** Run `npx testbotpro plan --targets .testbotpro/targets.json --work .testbotpro/work` (append `--modes adversarial,property` when testing invariants; every `fast-check` assertion must pass fixed `seed: 42` and `numRuns` at most `100`).
3. **`requests`:** Run `npx testbotpro requests --work .testbotpro/work` and generate each Vitest or Playwright test file at its `testPath` strictly against `specText` and `facade`.
4. **`judge`:** Run `npx testbotpro judge --work .testbotpro/work` to execute generated suites against the real implementation and record candidate findings.
5. **`classify`:** Run `npx testbotpro classify --work .testbotpro/work --list` and write JSON verdicts (`spec-violation`, `spec-ambiguity`, `test-wrong`, or `environment`) judged against the spec rather than implementation behavior.
6. **`report`:** Run `npx testbotpro report --work .testbotpro/work` to merge verdicts, separate real `spec-violation` bugs from `spec-ambiguity` questions for the user, and update `.testbotpro/work/catches.md`.

## Committing artifacts and logging catches

1. Commit written specs and durable Vitest or Playwright suites alongside the implementation; never delete or weaken a failing spec test without explicit user triage.
2. When `report` confirms a real `spec-violation` missed by existing project tests, you may append a concise entry to `~/.agents/testbotpro-wins.md` using the format `- YYYY-MM-DD | <repo> | <unit>: violated "<claim>"; <one-line root cause>` (never log secrets or tokens).

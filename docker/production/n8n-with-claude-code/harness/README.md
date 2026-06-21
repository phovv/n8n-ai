# Standup bot harness

Level-6 backpressure for the Week-3 N8N standup bot. **Zero runtime dependencies** —
runs on plain Node 18+.

## Run it

```bash
npm run check      # validate the workflow + run all tests (what CI runs)
npm run validate   # just the structural validation of standup.json + MCP config
npm test           # just the test suite (node --test)
```

## What's here

| File | Role |
|------|------|
| `merge-format.mjs` | the bot's `merge & format` logic + the `assertStandupOutput` gate, as pure functions |
| `validate.mjs` | structural validator for `standup.json` + MCP config (also a CLI) |
| `harness.test.mjs` | all tests: unit, output gate, validation, and contract (anti-drift) |
| `hooks/pre-commit` | local commit gate (see install below) |
| `PROOF.md` | captured red→green backpressure demonstration |

## Gates

- **CI**: `.github/workflows/standup-harness.yml` runs `npm run check` on every
  push/PR touching the bot (Node 20.x + 22.x), blocking on failure.
- **Pre-commit** (optional, local): installed via repo-local `core.hooksPath`:
  ```bash
  git config --local core.hooksPath docker/production/n8n-with-claude-code/harness/hooks
  ```
  To revert: `git config --local --unset core.hooksPath`.

## Editing the bot

Read `../CLAUDE.md` first. The key rule: if you change the `merge & format` node in
`standup.json`, update `merge-format.mjs` and the tests too — the contract test in
`harness.test.mjs` fails the moment the deployed node and the module diverge.

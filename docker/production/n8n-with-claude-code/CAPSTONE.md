# Capstone — Bring the Standup Bot to Level 6 (Harness Engineering)

> Final exercise: take a project I already built and engineer a harness around it
> until it reaches **Level 6 — Harness Engineering** (automated backpressure: tests
> / validation / a CI gate that catches failures and lets the agent self-correct
> without a human checking every step).

---

## Step 0 — Project & Path

- **Path chosen:** **Default — Week 3 N8N standup bot**
- **Project:** the bidirectional standup agent built in Week 3, living under
  `docker/production/n8n-with-claude-code/`.
- **What it is:** an n8n workflow (`workspace/standup.json`, "Standup MCP Server",
  12 nodes) that collects activity from **GitHub + Redmine + Slack**, normalizes it
  in a `merge & format` Code node, asks the **Claude Code** node to write the
  standup, and posts it back to **Slack**. The same workflow is exposed to Claude
  Code as an **MCP SSE tool** (`run_standup_workflow`), so Claude can trigger a
  standup on demand — that is the "bidirectional" part.

### Workflow flow

```
                ┌─ GitHub Commit  ─┐
triggers* ──────┼─ Redmine Issues ─┼──► merge & format ──► Claude Code ──► Send a message (Slack)
                └─ Slack Read Msg ─┘      (normalize/          (writes
                                           dedup/format)        standup)

triggers* = Schedule Trigger | Execute workflow (manual) | Webhook
            | MCP Server Trigger (run_standup_workflow) | Executed by Another Workflow
```

---

## Step 1 — Current level on the 8-Level ladder & target

### The ladder (Bassim Eledath — Levels of Agentic Engineering)

| Level | Name | Standup bot before capstone |
|-------|------|-----------------------------|
| 1–2 | Tab Complete → Agent IDE | passed |
| 3 | Context Engineering | ❌ no `CLAUDE.md`/rules for the standup project |
| 4 | Compounding Engineering | ⚠️ partial — reusable `setup_mcp_in_container.sh` + config |
| **5** | **MCPs & Skills** | ✅ **here** — workflow exposed as a working MCP SSE tool (`run_standup_workflow`) |
| 6 | Harness Engineering | ❌ no tests / no validation / no CI gate on the workflow |
| 7 | Background Agents | — (optional stretch) |
| 8 | Autonomous Agent Teams | — (optional stretch) |

### Current level: **Level 5**

The standup bot **uses an MCP tool** (Claude Code calls `run_standup_workflow` over
SSE, and the workflow itself drives the Claude Code node) — so it clears Level 5.
But it has **no automated safety net**:

- `standup.json` can be edited into a broken state (a connection pointing at a
  deleted node, a missing required node, malformed JSON) and **nothing catches it**.
- The `merge & format` logic — the one piece of real business logic — has **zero
  tests**. A regression in Slack noise-filtering, dedup, or formatting ships silently.
- The MCP config files (`settings.json`, `mcp_settings.json`) can drift or become
  invalid JSON with no check.
- There is **no CI gate and no pre-commit hook** for any of the above.

This is exactly the Week-2/3 pattern the capstone calls out: *"uses tools/MCPs but
has no automated safety net."* It is a demo, not production-ready.

> Note: the underlying npm package `n8n-nodes-claude-code-cli` (the node library)
> already has a strong harness (Biome + Vitest + GitHub Actions CI). That is the
> *foundation library*, not the standup bot. The bot — the Week 3 deliverable — has
> none of that wired up to its own artifacts. The capstone hardens **the bot**.

### Target: **Level 6 — Harness Engineering**

Add automated backpressure around the standup bot:

1. **Validation** of `standup.json` + MCP config (structure, connections, required
   nodes, valid JSON).
2. **Unit tests** for the `merge & format` logic (normalization, Slack noise filter,
   dedup, empty-input fallback, stats) + a **contract test** so the extracted module
   can't drift from the code embedded in the workflow.
3. **CI gate** (GitHub Actions) that runs validation + tests on every PR touching the
   bot, and **fails the build** on regression.
4. **Pre-commit hook** running the same checks locally.
5. **`CLAUDE.md`** for the standup project to backfill the Level 3 foundation.

Definition of done = a red/green gate the agent can read and self-correct against,
without a human reviewing every change.

---

## Step 2 — Foundation gate: Levels 3–5 are in place

*"You cannot skip levels."* One sentence + evidence per rung beneath Level 6.

- **L3 — Context Engineering:** the standup bot now has a context/rules doc
  describing the pipeline, the data contract, and the editing rules the harness
  depends on. — *Evidence:* [`CLAUDE.md`](./CLAUDE.md) *(added in this step; it was
  the missing rung, so per the gate's instruction it was created now).*

- **L4 — Compounding Engineering:** reusable, re-runnable tooling and accumulated
  conventions exist — the MCP installer script and the documented `{ source, title,
  url }` + `stats` contract that new sources extend without rework. — *Evidence:*
  [`workspace/setup_mcp_in_container.sh`](./workspace/setup_mcp_in_container.sh) and
  the "Compounding notes" section of [`CLAUDE.md`](./CLAUDE.md).

- **L5 — MCPs & Skills:** the workflow is exposed as a **working MCP SSE tool**
  (`run_standup_workflow`) that Claude Code calls to trigger a standup on demand. —
  *Evidence:* the `MCP Server Trigger` (`/run-standup`) and `run_standup_workflow`
  tool nodes in [`workspace/standup.json`](./workspace/standup.json), wired to Claude
  via [`claude-config/settings.json`](./claude-config/) (`standup-n8n` SSE server) and
  installed by [`setup_mcp_in_container.sh`](./workspace/setup_mcp_in_container.sh).

Foundation confirmed → cleared to build the Level 6 harness (Step 3).

---

## Step 3 — The Level 6 harness (the build)

A real, runnable feedback loop lives in [`harness/`](./harness/) — **zero runtime
dependencies**, runs on plain Node 18+ (`npm run check` = validate + test).

### (1) Automated tests / validation

| File | What it gates |
|------|---------------|
| `harness/merge-format.mjs` | the bot's core logic as a pure `mergeFormat()` + the `assertStandupOutput()` output gate |
| `harness/validate.mjs` | structural validation of `standup.json` + MCP config — valid JSON, required nodes present, every connection endpoint exists, no dup names, `merge & format` keeps its `activity` contract. Also a CLI |
| `harness/harness.test.mjs` | all tests in one file: logic, output gate, validation (broken-workflow cases), and the **anti-drift contract test** — runs the *real* code embedded in `standup.json` against the module and asserts identical output, so the tested thing and the shipped thing can't silently diverge |
| **in-workflow** `Validate Activity` node (added to `standup.json`) | n8n-native gate: throws on a malformed standup payload so a bad run **fails red in the execution log instead of posting garbage** to Slack. Wired `merge & format → Validate Activity → Claude Code`. |

**3 source files, 8 tests, all green.**

### (2) A gate that runs them on every change

- **CI** — [`.github/workflows/standup-harness.yml`](../../../.github/workflows/standup-harness.yml):
  on every push/PR touching the bot, runs validate + tests on a Node 20/22 matrix and
  **blocks on failure**.
- **Pre-commit hook** — `harness/hooks/pre-commit` (wired via repo-local
  `core.hooksPath`): runs the same gate locally and aborts the commit on failure, but
  only when the commit touches the bot.

### Proof of backpressure (red → green)

Full captured logs in [`harness/PROOF.md`](./harness/PROOF.md). Three layers proven:

1. **Tests/contract** — drop a noise filter → `# fail 2` 🔴 → restore → `# pass 8` 🟢.
2. **Validation** — delete a referenced node → `exit 1` + 3 errors 🔴 → real file → `exit 0` 🟢.
3. **Pre-commit** — stage a broken workflow → `git commit` aborted, HEAD unchanged 🔴 → fix → `✓ gate passed` 🟢.

> The hook even caught a bug in *itself* (a `pipefail` + `grep -q` SIGPIPE that let a
> bad commit through on the first try) before it would enforce anything — see PROOF.md.

### Bonus (cited)

- **Lint / type-check step**: CI runs `node --check` on every harness module.
- **Multi-version CI matrix** (Node 20.x, 22.x).
- **Runtime observability**: the in-workflow `Validate Activity` node surfaces a red,
  labelled n8n execution log on bad data instead of failing silently.

### Result: **Level 6 reached** — the standup bot now has automated backpressure at
three layers (commit, CI, and runtime). A regression in the logic, a broken workflow,
or malformed output is caught and surfaced for self-correction without a human
reviewing every change.

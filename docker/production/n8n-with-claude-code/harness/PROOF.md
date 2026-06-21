# Backpressure proof — red → green

The heart of the capstone: deliberately break the bot, show the gate catch it
(red), fix it, show the gate go green. Three independent gate layers are proven
below. All commands run from `docker/production/n8n-with-claude-code/harness`.

> Reproduce any of these yourself — the failures are scripted, not screenshots.

---

## Layer 1 — Tests + contract gate (logic regression)

**Break:** delete the Slack `bot_message` noise filter from `merge-format.mjs`.

```
$ node --test
not ok 1 - normalizes, filters Slack noise, dedupes, and counts stats
not ok 7 - deployed "merge & format" node === mergeFormat() module
# pass 6
# fail 2          ← 🔴 RED
```

Caught from two angles at once: the unit test for noise filtering **and** the
contract test (the deployed `standup.json` node no longer matches the module —
drift detected).

**Fix:** restore the filter line.

```
$ node --test
# pass 8
# fail 0          ← 🟢 GREEN
```

---

## Layer 2 — Workflow validation gate (broken structure)

**Break:** remove the `Claude Code` node that the workflow's connections still
reference.

```
$ node validate.mjs ./standup.broken.json
FAIL — ./standup.broken.json
  ✗ missing required node: "Claude Code"
  ✗ connection source "Claude Code" is not a defined node
  ✗ connection from "Validate Activity" points at undefined node "Claude Code"
$ echo $?
1                 ← 🔴 RED (non-zero exit fails CI)
```

**Fix:** validate the real workflow.

```
$ node validate.mjs ../workspace/standup.json
OK — ../workspace/standup.json is well-formed
$ echo $?
0                 ← 🟢 GREEN
```

---

## Layer 3 — Pre-commit hook (gate on every commit)

**Break:** stage a `standup.json` with the required `Send a message` node removed,
then attempt a real commit.

```
$ git commit -m "demo: harness must block this"
▶ standup bot changed — running harness gate (validate + tests)…
FAIL — ../workspace/standup.json
  ✗ missing required node: "Send a message"
  ✗ connection from "Claude Code" points at undefined node "Send a message"
✗ workflow/MCP validation failed — commit blocked.

$ git log --oneline -1
b0e2b41 Merge branch 'week3-n8n' into week-4-capstone   ← HEAD unchanged: 🔴 commit ABORTED
```

**Fix:** restore the workflow; the same commit now passes the gate.

```
▶ standup bot changed — running harness gate (validate + tests)…
# tests 30 ... # pass 30 # fail 0
✓ harness gate passed.                                   ← 🟢 GREEN
```

> Bonus story: the hook itself shipped with a real bug on the first try — under
> `set -o pipefail`, `git diff --cached | grep -q` made git exit with SIGPIPE, so
> the guard wrongly skipped the gate and a bad commit slipped through. The fix
> (capture the file list, then match) is in the hook with a comment. The harness
> demanded its own correctness before it could enforce anyone else's.

---

## Bonus gates wired in

- **Syntax/"type" check** in CI: `node --check *.mjs` on every harness module.
- **CI matrix**: the gate runs on Node 20.x and 22.x (`.github/workflows/standup-harness.yml`).
- **In-workflow gate**: the `Validate Activity` node throws inside n8n on malformed
  output, so a bad run fails red in the execution log instead of posting garbage to
  Slack — backpressure at runtime, not just at commit/CI time.

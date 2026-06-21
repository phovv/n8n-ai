# CLAUDE.md — Standup Bot (context & agent notes)

Context/rules doc for the **Week-3 N8N standup bot**. This backfills the Level 3
(Context Engineering) and Level 4 (Compounding) rungs the harness depends on. Read
this before editing `workspace/standup.json`, the MCP config, or the harness.

## What this bot is

An n8n workflow named **"Standup MCP Server"** (`workspace/standup.json`, 12 nodes)
that writes a daily standup and posts it to Slack. It runs from any of these
triggers: a 09:00 Schedule, a manual run, a Webhook (`/run-standup-test`), or the
**MCP Server Trigger** (`/run-standup`) exposed as the `run_standup_workflow` tool so
Claude Code can say *"run my standup."*

## Pipeline & data contract

```
GitHub Commit  ┐
Redmine Issues ┼─► merge & format ─► Claude Code ─► Send a message (Slack)
Slack Read Msg ┘   (Code node)        (resumeSession)
```

- **Sources** (all best-effort; any may be empty):
  - GitHub: `GET https://api.github.com/repos/phovv/n8n-ai/commits` → items with
    `json.commit.message` (or `json.message`) and `json.html_url`.
  - Redmine: `GET https://dev.zigexn.vn/issues.json` → `json.issues[]` with `id`,
    `subject`.
  - Slack: channel `history` → items with `json.text`, `json.subtype`.
- **`merge & format` (Code node) — the one piece of real business logic.** Its
  contract, which the tests pin:
  - Normalizes every source to `{ source, title, url }`.
  - GitHub `title` = first line of the commit message; skips empty messages.
  - Redmine `title` = `#<id> <subject>`.
  - Slack: **drops noise** — `subtype === 'channel_join'`, `subtype ===
    'bot_message'`, and empty/whitespace-only text.
  - **Dedups** on `source + '|' + title`.
  - Groups output under `GitHub` / `Redmine` / `Slack` headers, each line
    `- <title> (<url>)` (url omitted when empty).
  - **Empty input ⇒ `activity = "No activity found in last run."`** (never blank).
  - Returns `{ activity, stats: { github, redmine, slack } }` where each stat is the
    deduped count for that source.
- **Claude Code node** (`operation: resumeSession`) — keeps session memory, so it
  summarizes *yesterday* from the previous session, then writes *today* from
  `{{ $json.activity }}` in this fixed format:
  ```
  📋 Daily Standup — yyyy-MM-dd
  Yesterday: …   Today: …   Blockers: …
  ```
- **Send a message** posts `🤖 Daily Standup {{ result || output || text }}` to Slack.

## Rules when editing

1. **Do not change the `merge & format` output shape** (`activity` string + `stats`
   object) without updating `harness/merge-format.mjs` *and* the tests. The harness
   asserts the node code and the extracted module stay byte-identical (contract test)
   — if you edit one, edit both.
2. **Keep the empty-input fallback string exact** — downstream the Claude node and
   Slack message assume `activity` is never blank.
3. Every node referenced in `connections` must exist in `nodes`; every required node
   (a trigger, `merge & format`, `Claude Code`, `Send a message`) must be present.
   The validator enforces this.
4. Secrets (Slack channel IDs, API keys, OAuth tokens) live in n8n credentials or the
   container's `claude-config/`, **never** in `standup.json` or committed files. The
   `claude-config/` dir is git-ignored for this reason.
5. Run `npm test` (in `harness/`) before committing; CI runs the same gate on PRs.

## Compounding notes (Level 4)

- `workspace/setup_mcp_in_container.sh` is the reusable installer that registers the
  MCP server inside the `claude-code-runner` container — re-run it to rebuild the
  tool wiring instead of doing it by hand.
- The standup format and the `merge & format` contract above are the accumulated
  conventions: new sources should normalize into the same `{ source, title, url }`
  shape and add a `stats` key, so the format/test harness extends without rework.

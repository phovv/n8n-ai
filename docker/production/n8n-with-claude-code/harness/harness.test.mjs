import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { mergeFormat, assertStandupOutput, EMPTY_ACTIVITY } from './merge-format.mjs';
import { checkWorkflow, checkMcp, validateWorkflow } from './validate.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const workflowPath = resolve(here, '../workspace/standup.json');
const workflow = JSON.parse(readFileSync(workflowPath, 'utf8'));
const nodeCode = (name) => workflow.nodes.find((n) => n.name === name).parameters.jsCode;

// Shared fixtures (n8n item shape) — one real item per source, plus noise/dupes.
const github = [
	{ json: { commit: { message: 'feat: add validator\n\nbody ignored' }, html_url: 'https://gh/1' } },
	{ json: { message: 'fix: typo', html_url: 'https://gh/2' } },
	{ json: { commit: { message: '' } } }, // empty → skipped
	{ json: { commit: { message: 'feat: add validator' }, html_url: 'https://gh/1' } }, // dup title → deduped
];
const redmine = [{ json: { issues: [{ id: 101, subject: 'Fix login' }, { id: 101, subject: 'Fix login' }] } }];
const slack = [
	{ json: { text: 'Deployed to staging' } },
	{ json: { text: 'joined', subtype: 'channel_join' } },
	{ json: { text: 'beep', subtype: 'bot_message' } },
	{ json: { text: '  ' } },
	{ json: null },
];
const all = { github, redmine, slack };

// ---- merge & format logic ----
test('normalizes, filters Slack noise, dedupes, and counts stats', () => {
	const { activity, stats } = mergeFormat(all);
	assert.deepEqual(stats, { github: 2, redmine: 1, slack: 1 });
	assert.match(activity, /- feat: add validator \(https:\/\/gh\/1\)/);
	assert.doesNotMatch(activity, /body ignored|joined|beep/);
	const [g, r, s] = ['GitHub:', 'Redmine:', 'Slack:'].map((h) => activity.indexOf(h));
	assert.ok(g < r && r < s, 'fixed GitHub → Redmine → Slack order');
});

test('empty / noise-only input yields the exact fallback, never blank', () => {
	assert.deepEqual(mergeFormat({}), { activity: EMPTY_ACTIVITY, stats: { github: 0, redmine: 0, slack: 0 } });
	assert.equal(mergeFormat({ slack: [{ json: { text: ' ' } }] }).activity, EMPTY_ACTIVITY);
});

// ---- output gate (mirrored by the in-workflow "Validate Activity" node) ----
test('output gate accepts valid payloads, rejects malformed ones', () => {
	assert.ok(assertStandupOutput(mergeFormat(all)));
	assert.ok(assertStandupOutput(mergeFormat({})));
	assert.throws(() => assertStandupOutput({ stats: { github: 0, redmine: 0, slack: 0 } }), /activity/);
	assert.throws(() => assertStandupOutput({ activity: 'x', stats: { github: 0 } }), /stats/);
	assert.throws(() => assertStandupOutput(null), /activity/);
});

// ---- workflow validation ----
test('the real deployed standup.json is well-formed', () => {
	const { ok, errors } = validateWorkflow(workflowPath);
	assert.equal(ok, true, errors.join('; '));
});

test('validation catches broken workflows', () => {
	const good = {
		nodes: [
			{ name: 'Schedule Trigger', type: 'n8n-nodes-base.scheduleTrigger' },
			{ name: 'merge & format', type: 'code', parameters: { jsCode: 'return [{json:{activity:"x"}}]' } },
			{ name: 'Claude Code', type: 'claudeCode' },
			{ name: 'Send a message', type: 'slack' },
		],
		connections: { 'merge & format': { main: [[{ node: 'Claude Code' }]] } },
	};
	assert.deepEqual(checkWorkflow(good), []);

	// connection points at a deleted node
	const orphan = structuredClone(good);
	orphan.nodes = orphan.nodes.filter((n) => n.name !== 'Claude Code');
	assert.ok(checkWorkflow(orphan).some((e) => /undefined node "Claude Code"/.test(e)));
	assert.ok(checkWorkflow(orphan).some((e) => /missing required node: "Claude Code"/.test(e)));

	// duplicate names, and lost activity contract
	const dup = structuredClone(good);
	dup.nodes.push({ name: 'merge & format', type: 'code' });
	assert.ok(checkWorkflow(dup).some((e) => /duplicate node name/.test(e)));
	const noActivity = structuredClone(good);
	noActivity.nodes.find((n) => n.name === 'merge & format').parameters.jsCode = 'return [{json:{}}]';
	assert.ok(checkWorkflow(noActivity).some((e) => /no longer produces "activity"/.test(e)));
});

test('MCP config validation catches missing / non-http urls', () => {
	assert.deepEqual(checkMcp({ mcpServers: { a: { url: 'http://n8n:5678/x' } } }, 'm'), []);
	assert.ok(checkMcp({ mcpServers: { a: {} } }, 'm').length);
	assert.ok(checkMcp({ mcpServers: { a: { url: 'ftp://x' } } }, 'm').length);
	assert.ok(checkMcp({}, 'm').length);
});

// ---- contract: the deployed node code must behave like the module (anti-drift) ----
test('deployed "merge & format" node === mergeFormat() module', () => {
	const run = new Function('$items', nodeCode('merge & format'));
	for (const inputs of [all, { github }, { redmine }, { slack }, {}]) {
		const deployed = run((name) => ({ 'GitHub Commit': inputs.github || [], 'Redmine Issues': inputs.redmine || [], 'Slack Read Message': inputs.slack || [] })[name]);
		assert.deepEqual(deployed[0].json, mergeFormat(inputs), 'standup.json drifted from merge-format.mjs');
	}
});

test('deployed "Validate Activity" node throws on bad data, passes good data', () => {
	const run = (items) => new Function('items', nodeCode('Validate Activity'))(items);
	const good = [{ json: mergeFormat(all) }];
	assert.deepEqual(run(good), good);
	assert.throws(() => run([{ json: { activity: '', stats: {} } }]), /validation failed/);
});

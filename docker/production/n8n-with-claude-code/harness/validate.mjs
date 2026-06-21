/**
 * Structural validation for the standup workflow + MCP config — the well-formedness
 * gate. Catches a workflow edited into a broken state (bad JSON, a missing required
 * node, a connection pointing at a node that no longer exists) before it ships.
 *
 * CLI : node validate.mjs ../workspace/standup.json   (exits 1 on failure)
 * API : validateWorkflow(path) -> { ok, errors }
 */

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REQUIRED_NODES = ['merge & format', 'Claude Code', 'Send a message'];
const TRIGGER_HINTS = ['trigger', 'webhook', 'executeworkflow'];

/** Validate a parsed workflow object. */
export function checkWorkflow(wf) {
	const errors = [];
	if (!wf || !Array.isArray(wf.nodes)) return ['workflow.nodes is missing or not an array'];

	const names = wf.nodes.map((n) => n?.name);
	const have = new Set(names);

	const dupes = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
	if (dupes.length) errors.push(`duplicate node name(s): ${dupes.join(', ')}`);

	for (const r of REQUIRED_NODES) if (!have.has(r)) errors.push(`missing required node: "${r}"`);

	if (!wf.nodes.some((n) => TRIGGER_HINTS.some((h) => String(n?.type || '').toLowerCase().includes(h)))) {
		errors.push('no trigger node found (schedule/webhook/manual/mcp/executeWorkflow)');
	}

	for (const [source, outputs] of Object.entries(wf.connections || {})) {
		if (!have.has(source)) errors.push(`connection source "${source}" is not a defined node`);
		for (const branch of Object.values(outputs || {}).flat(2)) {
			if (branch?.node && !have.has(branch.node)) {
				errors.push(`connection from "${source}" points at undefined node "${branch.node}"`);
			}
		}
	}

	const code = wf.nodes.find((n) => n?.name === 'merge & format')?.parameters?.jsCode || '';
	if (code && !/return\s*\[/.test(code)) errors.push('"merge & format" no longer returns an array');
	if (code && !/activity/.test(code)) errors.push('"merge & format" no longer produces "activity"');

	return errors;
}

/** Validate an MCP config object. */
export function checkMcp(cfg, label) {
	if (!cfg?.mcpServers) return [`${label}: missing "mcpServers"`];
	const errors = [];
	for (const [name, server] of Object.entries(cfg.mcpServers)) {
		if (!server?.url) errors.push(`${label}: server "${name}" has no url`);
		else if (!/^https?:\/\//.test(server.url)) errors.push(`${label}: server "${name}" url is not http(s)`);
	}
	return errors;
}

const parseJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

/** Validate the workflow file + any sibling MCP config files. */
export function validateWorkflow(workflowPath) {
	let wf;
	try {
		wf = parseJson(workflowPath);
	} catch (e) {
		return { ok: false, errors: [`invalid JSON — ${e.message}`] };
	}

	const errors = checkWorkflow(wf);
	const base = dirname(workflowPath);
	for (const name of ['settings.json', 'mcp_settings.json']) {
		const path = resolve(base, '../claude-config', name);
		try {
			errors.push(...checkMcp(parseJson(path), `claude-config/${name}`));
		} catch (e) {
			if (e.code !== 'ENOENT') errors.push(`invalid JSON — claude-config/${name}: ${e.message}`);
		}
	}

	return { ok: errors.length === 0, errors };
}

// CLI
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	const target = process.argv[2] || resolve(dirname(fileURLToPath(import.meta.url)), '../workspace/standup.json');
	const { ok, errors } = validateWorkflow(target);
	if (ok) {
		console.log(`OK — ${target} is well-formed`);
	} else {
		console.error(`FAIL — ${target}\n` + errors.map((e) => `  ✗ ${e}`).join('\n'));
		process.exit(1);
	}
}

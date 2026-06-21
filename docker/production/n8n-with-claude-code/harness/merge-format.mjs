/**
 * The standup bot's data logic, extracted from the n8n "merge & format" Code node
 * so it can be unit-tested. The node reads inputs via the n8n `$items(name)` global;
 * here we take those same item arrays as an argument, so the function is pure.
 *
 * In : { github, redmine, slack } — arrays of n8n items ({ json }).
 *      Redmine issues live at redmine[0].json.issues (matching the deployed node).
 * Out: { activity: string (never blank), stats: { github, redmine, slack } }
 */

export const EMPTY_ACTIVITY = 'No activity found in last run.';

export function mergeFormat({ github = [], redmine = [], slack = [] } = {}) {
	const rows = [];

	for (const it of github) {
		const msg = it?.json?.commit?.message || it?.json?.message || '';
		if (msg) rows.push({ source: 'GitHub', title: msg.split('\n')[0], url: it?.json?.html_url || '' });
	}
	for (const issue of redmine[0]?.json?.issues || []) {
		rows.push({ source: 'Redmine', title: `#${issue.id} ${issue.subject || ''}`, url: '' });
	}
	for (const it of slack) {
		const j = it?.json;
		if (!j || j.subtype === 'channel_join' || j.subtype === 'bot_message' || !(j.text || '').trim()) continue;
		rows.push({ source: 'Slack', title: j.text, url: '' });
	}

	// Dedupe on source+title, then group by source in a fixed order.
	const seen = new Set();
	const grouped = { GitHub: [], Redmine: [], Slack: [] };
	for (const r of rows) {
		const key = `${r.source}|${r.title}`;
		if (seen.has(key)) continue;
		seen.add(key);
		grouped[r.source].push(r);
	}

	const activity = ['GitHub', 'Redmine', 'Slack']
		.filter((s) => grouped[s].length)
		.map((s) => `${s}:\n` + grouped[s].map((i) => `- ${i.title}${i.url ? ` (${i.url})` : ''}`).join('\n'))
		.join('\n\n')
		.trim();

	return {
		activity: activity || EMPTY_ACTIVITY,
		stats: { github: grouped.GitHub.length, redmine: grouped.Redmine.length, slack: grouped.Slack.length },
	};
}

/**
 * Output gate, mirrored by the in-workflow "Validate Activity" node. Throws on a
 * malformed standup payload so a bad run fails red instead of posting garbage.
 */
export function assertStandupOutput(json) {
	const j = json || {};
	if (typeof j.activity !== 'string' || !j.activity.trim()) {
		throw new Error('Standup validation failed: "activity" is missing or empty');
	}
	if (!j.stats || ['github', 'redmine', 'slack'].some((k) => typeof j.stats[k] !== 'number')) {
		throw new Error('Standup validation failed: "stats" is malformed');
	}
	return true;
}

#!/usr/bin/env node
/**
 * Seeds a Jira project with clearly fictional demo data for ReleaseGuard AI:
 * one release (version) and six issues that exercise every implemented risk
 * check. Uses the Jira Cloud REST API v3 with YOUR account (API token).
 *
 * This is a developer tool. It is not part of the Forge app and never runs
 * in production.
 *
 * Usage:
 *   node scripts/seed-demo-data.mjs --site your-site.atlassian.net --project "ReleaseGuard Demo"
 *
 * Credentials are read from a file OUTSIDE the repository (default
 * ~/.config/releaseguard/jira-demo.env, override with --env-file):
 *   JIRA_EMAIL=you@example.com
 *   JIRA_API_TOKEN=xxxxxxxx
 * Create a token at https://id.atlassian.com/manage-profile/security/api-tokens
 * and `chmod 600` the file. The script never prints the token.
 *
 * Safe to re-run: it reuses the release if it exists and refuses to create
 * duplicate issues when demo issues (label "releaseguard-demo") already exist.
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// ---------------------------------------------------------------------------
// Arguments and credentials
// ---------------------------------------------------------------------------
const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, arg, i, all) => (arg.startsWith('--') ? [...pairs, [arg.slice(2), all[i + 1]]] : pairs), [])
);
const site = (args.site ?? '').replace(/^https?:\/\//, '').replace(/\/$/, '');
const projectName = args.project ?? 'ReleaseGuard Demo';
const releaseName = args.release ?? 'v1.0';
const envFile = args['env-file'] ?? join(homedir(), '.config', 'releaseguard', 'jira-demo.env');

if (!/^[a-z0-9-]+\.atlassian\.net$/i.test(site)) {
  fail('Pass --site your-site.atlassian.net');
}

let env;
try {
  env = Object.fromEntries(
    readFileSync(envFile, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#') && line.includes('='))
      .map((line) => [line.slice(0, line.indexOf('=')).trim(), line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')])
  );
} catch {
  fail(`Could not read credentials file ${envFile}`);
}
if (!env.JIRA_EMAIL || !env.JIRA_API_TOKEN) {
  fail(`${envFile} must define JIRA_EMAIL and JIRA_API_TOKEN`);
}
const auth = 'Basic ' + Buffer.from(`${env.JIRA_EMAIL}:${env.JIRA_API_TOKEN}`).toString('base64');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}

/** Calls Jira; returns { status, body }. Never logs request headers. */
async function jira(method, path, body) {
  const response = await fetch(`https://${site}${path}`, {
    method,
    headers: { Authorization: auth, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  return { status: response.status, body: parsed };
}

async function jiraOk(method, path, body, what) {
  const result = await jira(method, path, body);
  if (result.status < 200 || result.status >= 300) {
    fail(`${what} failed (HTTP ${result.status}): ${JSON.stringify(result.body)}`);
  }
  return result.body;
}

function isoDate(offsetDays) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

/**
 * Creates an issue. If Jira rejects optional fields (e.g. a field missing
 * from the create screen), drops them, retries, and reports what was dropped.
 */
async function createIssue(projectId, issueTypeId, fields, optionalFieldNames) {
  let current = { project: { id: projectId }, issuetype: { id: issueTypeId }, ...fields };
  const dropped = [];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const result = await jira('POST', '/rest/api/3/issue', { fields: current });
    if (result.status === 201) {
      return { key: result.body.key, id: result.body.id, dropped };
    }
    const rejected = Object.keys(result.body?.errors ?? {}).filter((name) => optionalFieldNames.includes(name) && name in current);
    if (result.status !== 400 || rejected.length === 0) {
      fail(`Creating "${fields.summary}" failed (HTTP ${result.status}): ${JSON.stringify(result.body)}`);
    }
    for (const name of rejected) {
      dropped.push(`${name} (${result.body.errors[name]})`);
      delete current[name];
    }
  }
  fail(`Creating "${fields.summary}" failed after retries.`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
console.log(`Seeding ReleaseGuard demo data on ${site}`);

const me = await jiraOk('GET', '/rest/api/3/myself', null, 'Authentication check');
console.log(`✔ Signed in as ${me.displayName}`);

const projects = await jiraOk('GET', `/rest/api/3/project/search?query=${encodeURIComponent(projectName)}`, null, 'Project lookup');
const project = projects.values.find((p) => p.name === projectName) ?? projects.values[0];
if (!project) fail(`No project named "${projectName}" found.`);
console.log(`✔ Project ${project.name} (${project.key}, id ${project.id})`);

// Refuse to duplicate demo issues.
const existing = await jiraOk(
  'POST',
  '/rest/api/3/search/jql',
  { jql: `project = ${project.id} AND labels = releaseguard-demo`, maxResults: 1, fields: ['summary'] },
  'Duplicate check'
);
if (existing.issues.length > 0) {
  fail(`Demo issues already exist in ${project.key} (label "releaseguard-demo"). Delete them first to re-seed.`);
}

// Release (version): reuse if present.
const versions = await jiraOk('GET', `/rest/api/3/project/${project.id}/versions`, null, 'Version lookup');
let version = versions.find((v) => v.name === releaseName);
if (version) {
  console.log(`✔ Reusing release ${version.name} (id ${version.id})`);
} else {
  version = await jiraOk(
    'POST',
    '/rest/api/3/version',
    {
      projectId: Number(project.id),
      name: releaseName,
      description: 'ReleaseGuard AI demo release (fictional data).',
      startDate: isoDate(-14),
      releaseDate: isoDate(6),
    },
    'Creating release'
  );
  console.log(`✔ Created release ${version.name} (id ${version.id}), due ${version.releaseDate}`);
}

// Issue type: prefer Task, then Story, then any non-subtask type.
const typesResponse = await jiraOk('GET', `/rest/api/3/issue/createmeta/${project.id}/issuetypes`, null, 'Issue type lookup');
const types = typesResponse.issueTypes ?? typesResponse.values ?? [];
const issueType =
  types.find((t) => t.name === 'Task') ?? types.find((t) => t.name === 'Story') ?? types.find((t) => !t.subtask);
if (!issueType) fail('No usable issue type found in the project.');
console.log(`✔ Using issue type ${issueType.name}`);

const OPTIONAL = ['priority', 'duedate', 'fixVersions', 'labels', 'assignee'];
const base = (summary, extra) => ({
  summary,
  labels: ['releaseguard-demo'],
  fixVersions: [{ id: version.id }],
  assignee: { accountId: me.accountId },
  priority: { name: 'Medium' },
  ...extra,
});

const plan = [
  { id: 'A', fields: base('Payment gateway times out under peak load', { priority: { name: 'Highest' } }), expect: 'Critical unresolved (+25)' },
  { id: 'B', fields: base('Session tokens not invalidated on password reset', { priority: { name: 'High' }, assignee: null }), expect: 'High priority (+15), unassigned' },
  { id: 'C', fields: base('Update release notes for v1.0', { duedate: isoDate(-6) }), expect: 'Overdue (+15)' },
  { id: 'D', fields: base('Enable new checkout flow for all customers'), expect: 'Blocked by E (+20)' },
  { id: 'E', fields: base('Complete fraud-check API integration'), expect: 'Blocker of D (no finding)' },
  { id: 'F', fields: base('Migrate order history database', { priority: { name: 'Highest' } }), expect: 'Done: ignored', done: true },
];

const created = {};
for (const item of plan) {
  const fields = { ...item.fields };
  if (fields.assignee === null) delete fields.assignee;
  const issue = await createIssue(project.id, issueType.id, fields, OPTIONAL);
  created[item.id] = issue;
  console.log(`✔ ${item.id} ${issue.key}: ${item.fields.summary}  →  expected: ${item.expect}`);
  if (issue.dropped.length) console.log(`  ⚠ Jira rejected: ${issue.dropped.join('; ')}`);
}

// Transition F to a "done" status.
const doneIssue = created.F;
const transitions = await jiraOk('GET', `/rest/api/3/issue/${doneIssue.key}/transitions`, null, 'Transition lookup');
const toDone = transitions.transitions.find((t) => t.to?.statusCategory?.key === 'done');
if (toDone) {
  await jiraOk('POST', `/rest/api/3/issue/${doneIssue.key}/transitions`, { transition: { id: toDone.id } }, 'Moving F to done');
  console.log(`✔ ${doneIssue.key} moved to "${toDone.to.name}"`);
} else {
  console.log(`⚠ No transition to a done status found for ${doneIssue.key}; move it to Done manually.`);
}

// Link: D is blocked by E. Jira's POST /issueLink direction is easy to get
// backwards, so create the link and then verify it from D's side.
const blocked = created.D.key;
const blocker = created.E.key;
const linkTypes = await jiraOk('GET', '/rest/api/3/issueLinkType', null, 'Link type lookup');
if (!linkTypes.issueLinkTypes.some((t) => t.name === 'Blocks')) {
  fail('This site has no "Blocks" issue link type.');
}

async function dIsBlockedByE() {
  const issue = await jiraOk('GET', `/rest/api/3/issue/${blocked}?fields=issuelinks`, null, 'Reading links');
  return issue.fields.issuelinks.find((l) => l.type.name === 'Blocks' && (l.inwardIssue?.key === blocker || l.outwardIssue?.key === blocker));
}

await jiraOk('POST', '/rest/api/3/issueLink', { type: { name: 'Blocks' }, inwardIssue: { key: blocked }, outwardIssue: { key: blocker } }, 'Linking');
let link = await dIsBlockedByE();
if (link && link.outwardIssue?.key === blocker) {
  // Created the wrong way round ("D blocks E"): delete and swap.
  await jiraOk('DELETE', `/rest/api/3/issueLink/${link.id}`, null, 'Removing reversed link');
  await jiraOk('POST', '/rest/api/3/issueLink', { type: { name: 'Blocks' }, inwardIssue: { key: blocker }, outwardIssue: { key: blocked } }, 'Re-linking');
  link = await dIsBlockedByE();
}
if (link?.inwardIssue?.key === blocker) {
  console.log(`✔ ${blocked} "${link.type.inward}" ${blocker}`);
} else {
  console.log(`⚠ Could not verify that ${blocked} is blocked by ${blocker}; check the link in Jira.`);
}

console.log('\nDone. Expected analysis of', releaseName + ': score 75 / 100, Critical risk, Not ready, 6 issues evaluated, 5 unresolved.');

# Implementation status

Last updated: 2026-12-16 (phase 6 deployed, awaiting verification in Rovo Chat; phase 7 MCP configured, not deployed).

Legend: ✅ done and verified · 🟡 done, awaiting verification in Jira · 🔶 partial · ⬜ not started

## Phases

| Phase | Status | Notes |
|---|---|---|
| 1. Foundation | ✅ | TypeScript backend and frontend, layered structure, health resolver, error envelope, tests, lint. Deployed to development and installed on the dev site. |
| 2. Jira integration | ✅ | Project from context, releases (paginated), release issues (paginated), priorities, statuses, due dates, issue links. Verified with automated tests and on the dev site (project RD, release v1.0). |
| 3. Risk engine | ✅ | Deterministic scoring, bands, readiness, evidence-backed findings, recommendations text, risk dashboard, history. 63 automated tests. Verified on a real release: seeded v1.0 produced exactly the expected 75 / Critical / Not ready with 4 findings. |
| 4. Confluence and dependencies | 🔶 | Dependency intelligence from Jira "Blocks" links done (list view and longest chain). Confluence not started. |
| 5. Recommendations and actions | ✅ | Two user-confirmed actions (add comment, create linked remediation issue) with permission checks, server-side finding re-check, duplicate prevention, read-back verification and action history. **Verified on the dev site** (RD v1.0: comment on RD-1, remediation issue RD-7 created and linked; both logged as succeeded). Bug found in that test and fixed: the remediation issue inherited the project's default priority (Critical) and was scored as a new risk (75 → 100). Issues labelled `releaseguard` are now listed as remediation in progress and not scored (rules `rules-2026.12.2`). 82 automated tests. Other actions from the prompt (assign issue, update field) not implemented. |
| 6. Rovo agent | 🟡 | `rovo:agent` "ReleaseGuard AI" with two read-only GET actions: list releases, and get release risk (same deterministic engine; next unreleased release by default; top 10 findings with absolute issue links; not-evaluated checks; blocking chain; remediation in progress). Manifest checked against the Forge CLI 14.2.0 schema and current docs; `forge lint` clean; deployed to development (4.2.0). 101 automated tests. **Not yet verified in Rovo Chat** on the dev site (requires Rovo to be activated there). |
| 7. MCP and Teamwork Graph | 🔶 | MCP: `rovo:mcp` module exposing the two read-only agent actions as tools, plus the required `app.rovo` metadata. Not yet deployed (Forge CLI upgraded to 16.2.0 to support `app.rovo`; needs `forge login` again). Teamwork Graph: researched, not implemented (see api-integrations.md). |
| 8. Final QA and submission | ⬜ | |

## Features

| Feature | Status |
|---|---|
| Project page module inside Jira projects | ✅ |
| Release list with status, dates, description; empty state | ✅ |
| Release issue list with links back to Jira | ✅ |
| Analyze release → score, classification, readiness | ✅ |
| Findings: critical / high priority, overdue, blocked dependency | ✅ |
| Checks reported as not evaluated: approvals, release requirements, documentation | ✅ (by design until configurable) |
| Dependency view and longest blocking chain | ✅ |
| Recommendations (guidance only) | 🟡 |
| Analysis history and score change | 🟡 |
| Loading, empty, error, permission-denied, no-release, partial-failure states | 🟡 |
| Project selector across projects | ⬜ (the project page uses the current project; a global page would be needed) |
| Settings (configurable weights, approval/requirement definitions) | ⬜ |
| Confluence decisions and evidence | ⬜ |
| Jira remediation actions with confirmation and history | 🟡 (comment, create remediation issue) |
| Rovo agent (read-only Q&A on release risk) | 🟡 |
| MCP tools (same read-only actions) | 🔶 (configured; not deployed or tested) |
| Teamwork Graph | ⬜ |

## Integrations

| Integration | Implemented | Tested |
|---|---|---|
| Jira REST v3 (read) | Yes | Automated tests with fake Jira; verified on the dev site. |
| Jira REST v3 (write: comment, create issue, link) | Yes | Automated tests with fake Jira; verified on the dev site (RD-1 comment, RD-7 created and linked). |
| Forge KVS | Yes | Automated tests with in-memory store; history write verified indirectly on the dev site (Activity tab not yet checked). |
| Confluence | No | — |
| Rovo agent and actions | Yes | Automated tests (handlers and service on fake Jira). Deployed; not yet tested in Rovo Chat. |
| MCP (`rovo:mcp`) | Yes (manifest only) | Not yet deployed or tested. |
| Teamwork Graph | No | — |

## Known bugs and limitations

- No known bugs.
- Any unresolved issue labelled `releaseguard` is treated as remediation and not scored; adding that label by hand hides the issue's risk (it is still listed in the UI as remediation in progress).
- Releases over 500 issues are truncated (reported in the UI).
- Due dates are compared in UTC.
- Stored history scores reflect the permissions of the user who ran the analysis.
- Action records store Atlassian account ids (personal data reporting to review before Marketplace).
- React 16 prevents using current Atlaskit components; styles imitate ADS.

## Manual configuration required

- Rovo must be activated on the Jira site for the ReleaseGuard AI agent to appear in Rovo Chat.

- Demo data: `node scripts/seed-demo-data.mjs --site <site>.atlassian.net --project "ReleaseGuard Demo"` creates release v1.0 and six fictional issues (credentials in `~/.config/releaseguard/jira-demo.env`, outside the repo). Expected result: 75 / Critical / Not ready.

## Remaining submission blockers

1. Verify the Rovo agent in Rovo Chat on the dev site (Rovo must be activated on the site).
2. Confluence integration (phase 4).
3. Deploy and verify MCP; decide on Teamwork Graph (phase 7).
4. Codegeist submission materials (video, description, screenshots).

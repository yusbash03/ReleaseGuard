# Implementation status

Last updated: 2026-12-16 (phases 1–3 verified on real Jira data).

Legend: ✅ done and verified · 🟡 done, awaiting verification in Jira · 🔶 partial · ⬜ not started

## Phases

| Phase | Status | Notes |
|---|---|---|
| 1. Foundation | ✅ | TypeScript backend and frontend, layered structure, health resolver, error envelope, tests, lint. Deployed to development and installed on the dev site. |
| 2. Jira integration | ✅ | Project from context, releases (paginated), release issues (paginated), priorities, statuses, due dates, issue links. Verified with automated tests and on the dev site (project RD, release v1.0). |
| 3. Risk engine | ✅ | Deterministic scoring, bands, readiness, evidence-backed findings, recommendations text, risk dashboard, history. 63 automated tests. Verified on a real release: seeded v1.0 produced exactly the expected 75 / Critical / Not ready with 4 findings. |
| 4. Confluence and dependencies | 🔶 | Dependency intelligence from Jira "Blocks" links done (list view and longest chain). Confluence not started. |
| 5. Recommendations and actions | 🔶 | Read-only recommendations per finding. No Jira write actions, confirmation flow or action history yet. |
| 6. Rovo agent | ⬜ | |
| 7. MCP and Teamwork Graph | ⬜ | |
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
| Jira remediation actions with confirmation and history | ⬜ |
| Rovo agent | ⬜ |
| MCP tools | ⬜ |
| Teamwork Graph | ⬜ |

## Integrations

| Integration | Implemented | Tested |
|---|---|---|
| Jira REST v3 (read) | Yes | Automated tests with fake Jira; verified on the dev site. |
| Forge KVS | Yes | Automated tests with in-memory store; history write verified indirectly on the dev site (Activity tab not yet checked). |
| Confluence | No | — |
| Rovo / MCP / Teamwork Graph | No | — |

## Known bugs and limitations

- No known bugs.
- Releases over 500 issues are truncated (reported in the UI).
- Due dates are compared in UTC.
- Stored history scores reflect the permissions of the user who ran the analysis.
- React 16 prevents using current Atlaskit components; styles imitate ADS.

## Manual configuration required

- Demo data: `node scripts/seed-demo-data.mjs --site <site>.atlassian.net --project "ReleaseGuard Demo"` creates release v1.0 and six fictional issues (credentials in `~/.config/releaseguard/jira-demo.env`, outside the repo). Expected result: 75 / Critical / Not ready.

## Remaining submission blockers

1. Confluence integration (phase 4).
2. Remediation actions (phase 5).
3. Rovo agent (phase 6): verify current module and action schema first.
4. Codegeist submission materials (video, description, screenshots).

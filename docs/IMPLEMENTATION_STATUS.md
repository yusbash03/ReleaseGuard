# Implementation status

Last updated: 2026-12-20 (production installed via the installation link and verified; video and Devpost form remaining).

Legend: ✅ done and verified · 🟡 done, awaiting verification in Jira · 🔶 partial · ⬜ not started

## Phases

| Phase | Status | Notes |
|---|---|---|
| 1. Foundation | ✅ | TypeScript backend and frontend, layered structure, health resolver, error envelope, tests, lint. Deployed to development and installed on the dev site. |
| 2. Jira integration | ✅ | Project from context, releases (paginated), release issues (paginated), priorities, statuses, due dates, issue links. Verified with automated tests and on the dev site (project RD, release v1.0). |
| 3. Risk engine | ✅ | Deterministic scoring, bands, readiness, evidence-backed findings, recommendations text, risk dashboard, history. 63 automated tests. Verified on a real release: seeded v1.0 produced exactly the expected 75 / Critical / Not ready with 4 findings. |
| 4. Confluence and dependencies | 🔶 | Dependency intelligence from Jira "Blocks" links done (list view and longest chain). Confluence not started. |
| 5. Recommendations and actions | ✅ | Two user-confirmed actions (add comment, create linked remediation issue) with permission checks, server-side finding re-check, duplicate prevention, read-back verification and action history. **Verified on the dev site** (RD v1.0: comment on RD-1, remediation issue RD-7 created and linked; both logged as succeeded). Bug found in that test and fixed: the remediation issue inherited the project's default priority (Critical) and was scored as a new risk (75 → 100). Issues labelled `releaseguard` are now listed as remediation in progress and not scored (rules `rules-2026.12.2`). 82 automated tests. Other actions from the prompt (assign issue, update field) not implemented. |
| 6. Rovo agent | ✅ | `rovo:agent` "ReleaseGuard AI" with two read-only GET actions (list releases, get release risk) on the same deterministic engine, plus an **Ask ReleaseGuard AI in Rovo** button (Forge bridge `rovo.open`). **Verified in Rovo Chat on the dev site (2026-12-18):** "Is release v1.0 in project RD ready to ship?" answered 90/100, Critical, Not ready with RD-1 and RD-4 findings, owners and recommendations; logs show `agent.release_risk` (score 90, 5 findings). |
| 7. MCP and Teamwork Graph | 🟡 | **MCP:** `rovo:mcp` exposing the two read-only agent actions as tools, plus `app.rovo` metadata; deployed, not yet tested from Rovo Studio or an MCP client. **Teamwork Graph:** "Done issue with unmerged pull request" check via the curated `jiraWorkItemLinkedExternalPullRequests` query. On the dev site the query is authorised and finds the RD-6 pull request link, but Teamwork Graph returns the pull request itself as null (`NullValueInNonNullableField`), even with both scopes on and a public repo; likely a Preview platform issue. **Fallback:** Jira development information (JQL `development[pullrequests].open > 0`, `read:jira-work`), verified end to end on the dev site: RD v1.0 went from 75 to 90 with the RD-6 finding. 141 automated tests. |
| 8. Final QA and submission | 🔶 | Final checks on 2026-12-18: 141 tests, typecheck, ESLint, frontend build and `forge lint` all clean; `npm audit --omit=dev` finds 0 vulnerabilities; readiness review warnings fixed; version 1.0.0; icons. **Production (Forge version 2.0.0) installed through the judges' installation link on the dev site and verified on 2026-12-20: v1.0 analysed at 90 / 5 findings in the production logs.** Submission write-up, installation link and demo script in `docs/SUBMISSION.md`. **Remaining:** demo video, Devpost form; optional MCP test from Rovo Studio. |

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
| Rovo agent (read-only Q&A on release risk) | ✅ |
| MCP tools (same read-only actions) | 🟡 (deployed; not tested) |
| Unmerged pull request check | ✅ via Jira fallback (verified: RD v1.0 scored 90 with "RD-6 is Done but has an unmerged pull request"); Teamwork Graph path blocked by platform issue |
| Teamwork Graph | 🟡 |

## Integrations

| Integration | Implemented | Tested |
|---|---|---|
| Jira REST v3 (read) | Yes | Automated tests with fake Jira; verified on the dev site. |
| Jira REST v3 (write: comment, create issue, link) | Yes | Automated tests with fake Jira; verified on the dev site (RD-1 comment, RD-7 created and linked). |
| Forge KVS | Yes | Automated tests with in-memory store; history write verified indirectly on the dev site (Activity tab not yet checked). |
| Confluence | No | — |
| Rovo agent and actions | Yes | Automated tests; verified in Rovo Chat on the dev site (answer matched the engine: 90, Critical, Not ready). |
| MCP (`rovo:mcp`) | Yes | Deployed; not yet tested. |
| Teamwork Graph API | Yes | Automated tests on a fake GraphQL endpoint. On the dev site: authorised, relationship found, pull request node returned as null (platform issue, see api-integrations.md). |
| Jira development information (fallback) | Yes | Automated tests; verified end to end on the dev site (RD v1.0: 75 → 90, RD-6 finding). |

## Known bugs and limitations

- No known bugs.
- Teamwork Graph returns linked GitHub pull requests as null on the dev site (see api-integrations.md); the Jira development information fallback is used meanwhile and gives no pull request titles or links.
- Teamwork Graph is a Preview API; an empty pull request result can mean missing access rather than no pull requests (the UI says so).
- Any unresolved issue labelled `releaseguard` is treated as remediation and not scored; adding that label by hand hides the issue's risk (it is still listed in the UI as remediation in progress).
- Releases over 500 issues are truncated (reported in the UI).
- Due dates are compared in UTC.
- Stored history scores reflect the permissions of the user who ran the analysis.
- Action records store Atlassian account ids (personal data reporting to review before Marketplace).
- React 16 prevents using current Atlaskit components; styles imitate ADS.

## Manual configuration required

- The demo site (one-atlas-ktpm) now runs the **production** installation. Switch back to development only after judging ends (3 Feb 2027).

- Teamwork Graph pull request data needs a development tool connected to the Jira site (e.g. the GitHub for Atlassian app) and an organization admin to approve the app's Teamwork Graph scopes.

- Rovo must be activated on the Jira site for the ReleaseGuard AI agent to appear in Rovo Chat.

- Demo data: `node scripts/seed-demo-data.mjs --site <site>.atlassian.net --project "ReleaseGuard Demo"` creates release v1.0 and six fictional issues (credentials in `~/.config/releaseguard/jira-demo.env`, outside the repo). Expected result: 75 / Critical / Not ready.

## Remaining submission blockers

1. Record the demo video and take screenshots (script in `docs/SUBMISSION.md`).
2. Submit on Devpost before **22 Dec 2026, 12:00 pm PT**: category Apps for Software Teams; bonus prizes Best Agents, Best app with Atlassian MCP, Best Teamwork Graph integration (write-ups in `docs/SUBMISSION.md`, aligned with the official rules).
3. Optional: Confluence integration (phase 4); report the Teamwork Graph null-node issue to Atlassian; test MCP from Rovo Studio.
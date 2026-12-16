# API integrations

## Jira Cloud REST API v3 (implemented)

All calls go through `src/infrastructure/jira/` using `asUser().requestJira`, so results are limited to what the current user can see in Jira.

| Purpose | Endpoint | Pagination | Scope |
|---|---|---|---|
| Current project | `GET /rest/api/3/project/{projectId}` | — | `read:jira-work` |
| Project releases | `GET /rest/api/3/project/{projectId}/version?startAt&maxResults=50&orderBy=-releaseDate` | Offset (`startAt` / `isLast`), max 20 pages | `read:jira-work` |
| One release | `GET /rest/api/3/version/{id}` | — | `read:jira-work` |
| Release issues | `POST /rest/api/3/search/jql` with `project = {id} AND fixVersion = {id}` | Token (`nextPageToken`), 100 per page, 500 issues max | `read:jira-work` |

Fields requested from search: `summary, status, priority, issuetype, duedate, assignee, issuelinks`. Issue links include a summary of each linked issue (status, priority, type), which is how blockers outside the release are evaluated.

**Failure handling** (`jiraClient.ts`):

| Situation | Behaviour |
|---|---|
| HTTP 429 / 503 | Retry up to 2 times, honouring `Retry-After`, each wait capped at 5 s (function timeout is 25 s) |
| 401 / 403 | `PERMISSION_DENIED` |
| 404 | `NOT_FOUND` |
| Other non-2xx | `UPSTREAM_ERROR` with the HTTP status |
| Network failure | `UPSTREAM_ERROR` |
| Unexpected JSON shape | `UPSTREAM_ERROR` (validated with zod) |

**Limitations**
- Releases with more than 500 issues are truncated; the UI says so and readiness is at best "at risk".
- Due dates are compared as calendar dates in UTC.
- Only the "Blocks" link type is treated as a dependency.

### Remediation actions (writes)

Scopes verified against Atlassian's published OpenAPI spec for Jira Cloud REST v3 (`swagger-v3.v3.json`).

| Purpose | Endpoint | Scope |
|---|---|---|
| User's permissions | `GET /rest/api/3/mypermissions?projectId&permissions=ADD_COMMENTS,CREATE_ISSUES,LINK_ISSUES` (`permissions` is required) | `read:jira-work` |
| Issue type for new work | `GET /rest/api/3/issue/createmeta/{projectId}/issuetypes` (Task, else Story, else first non-subtask) | `read:jira-work` |
| Add comment (ADF body) | `POST /rest/api/3/issue/{key}/comment` | `write:jira-work` |
| Verify comment | `GET /rest/api/3/issue/{key}/comment/{id}` | `read:jira-work` |
| Create remediation issue (ADF description, label `releaseguard`, Fix version = release) | `POST /rest/api/3/issue` | `write:jira-work` |
| Link new issue to the finding's issue ("Relates") | `POST /rest/api/3/issueLink` (returns no body) | `write:jira-work` |
| Verify issue, Fix version and link | `GET /rest/api/3/issue/{key}?fields=summary,fixVersions,issuelinks` | `read:jira-work` |

If issue creation fails with HTTP 400 while a Fix version is included (some projects hide that field on the create screen), it is retried once without it and reported as a partial success.

## Forge Key-Value Storage (implemented)

`@forge/kvs`, scope `storage:app`.

| Key | Contents |
|---|---|
| `analysis-history:{projectId}:{releaseId}` | Last 20 analysis summaries (no Jira content) |
| `action-claim:{projectId}:{releaseId}:{findingId}:{actionType}` | Duplicate-prevention claim, written with `keyPolicy: FAIL_IF_EXISTS` |
| `action-history:{projectId}:{releaseId}` | Last 50 action executions |

## Confluence (not implemented)

Planned for phase 4. Will need `read:confluence-content.summary` and/or `search:confluence`. Must be verified against current docs before implementation.

## Rovo agent, MCP, Teamwork Graph (not implemented)

Planned for phases 6–7. `@forge/api` 8.6 exposes `requestTeamworkGraph`, but required modules, scopes and availability must be verified against current Atlassian documentation before any manifest change. None of these are declared in the manifest yet.

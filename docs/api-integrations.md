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

## Rovo agent (implemented; real-site verification pending)

Verified against the Forge manifest schema shipped with Forge CLI 14.2.0 (`@forge/manifest`, which `forge lint` validates against) and the current docs for the [`rovo:agent`](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-agent/) and [`action`](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/) modules.

| Manifest item | Purpose |
|---|---|
| `rovo:agent` `releaseguard-agent` | "ReleaseGuard AI" agent in Rovo Chat. Prompt requires answers to come only from action results, and requires not-evaluated checks to be reported as such. |
| `action` `releaseguard-list-releases` (`actionVerb: GET`) | Function `list-releases` → `index.listReleasesAction`. Input `projectKey` (optional). |
| `action` `releaseguard-get-release-risk` (`actionVerb: GET`) | Function `get-release-risk` → `index.getReleaseRiskAction`. Inputs `projectKey`, `releaseName` (both optional). |

How it works:
- Rovo calls the function with `payload` = the inputs the LLM extracted, plus, on some pages, `payload.context.jira` (e.g. `projectKey`). The project is the key given in chat, otherwise the page's project. With no release name, the next unreleased release is analysed.
- `ReleaseAssistantService` resolves key/name to ids and reuses `ReleaseService.computeAnalysis`, so the agent sees exactly the page's deterministic result. It does **not** write history.
- Results are JSON (`{ ok: true, result }` or `{ ok: false, error }`). Rovo turns them into the reply.
- Extra endpoint: `GET /rest/api/3/serverInfo` (no scope required) for the site base URL, used for absolute issue links. If it fails, links fall back to relative paths.
- No new scopes were needed (`read:jira-work` covers `GET /rest/api/3/project/{projectIdOrKey}`).

Limitations (from Atlassian docs):
- Rovo must be activated on the site, or the agent does not appear.
- Agents run from Automation rules do not invoke `CREATE`/`UPDATE`/`DELETE`/`TRIGGER` actions; ReleaseGuard's actions are all `GET`.
- Action descriptions are limited to 255 characters (enforced by `forge lint`).
- The agent cannot change Jira. Remediation stays in the ReleaseGuard page behind confirmation.

## MCP (implemented; deploy and verification pending)

Verified against the [`rovo:mcp`](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/) docs and the Forge CLI 16.2.0 schema.

- `rovo:mcp` `releaseguard-mcp` ("ReleaseGuard AI") exposes `releaseguard-list-releases` and `releaseguard-get-release-risk` as tools. It reuses the Rovo actions unchanged: same handlers, validation, `asUser()` and read-only behaviour.
- `app.rovo` (tag `rguard`, description, keywords) is required with `rovo:mcp` from 5 Jan 2027, and lets agents discover the tools. Limits: tag ≤ 8 characters, description ≤ 100, keywords ≤ 50 characters combined.
- Consumers: custom agents in Rovo Studio, and (Preview) third-party MCP clients at `https://mcp.atlassian.com/forge/<app id>`, which a site or org admin must enable. See [setup.md](setup.md#using-the-mcp-tools).
- No new scopes.

## Teamwork Graph (implemented; blocked on the dev site, Jira fallback in use)

Used for one check: **a Done issue whose linked pull request is still open or a draft** (`unmerged_pull_request`, high, 15 points). Jira says the work is finished, but its code is not merged, so it may not ship.

Verified against the current docs (Teamwork Graph API, curated queries, scopes, limitations) and the site's GraphQL schema (`GET /gateway/api/graphql/twg/schema`).

| Item | Detail |
|---|---|
| Call | `asUser().requestTeamworkGraph(query, variables, 'releaseguard_linkedPullRequests')` (`@forge/api` 8.6) |
| Query | Curated `jiraWorkItemLinkedExternalPullRequests(id: <work item ARI>, first: 25)` → `ExternalPullRequest { id displayId title status url }`. Up to 10 issues per request using aliases (`i0`, `i1`, …), batches sent one after another. |
| Work item ARI | `ari:cloud:jira:<cloudId>:issue/<issueId>`. `cloudId` comes from the trusted Forge context (`cloudId` or `installContext`). |
| Issues checked | Only the release's Done issues, at most 100 per analysis (`MAX_DEVELOPMENT_ISSUES`). |
| Unmerged statuses | `OPEN`, `DRAFT` (`ExternalPullRequestStatus`). `MERGED`, `DECLINED` and `UNKNOWN` raise nothing. |
| Scopes | `read:graph:issue:jira`, `read:graph:pull-request:external` |

**Status on the dev site (2026-12-17):** the call is authorised and the query is valid, and Teamwork Graph finds the RD-6 → pull request relationship. But it returns the pull request node as `null` (`NullValueInNonNullableField` at `/i0/edges[0]/node`, "the code involved in retrieving data has wrongly returned a null value"). This persisted with both scopes enabled under Connected apps → Permissions and with a public GitHub repository. It appears to be a Teamwork Graph (Preview) platform issue; the app reports it with an explanation and uses the Jira fallback below.

### Jira development information (fallback)

When Teamwork Graph is unavailable for any reason, **or returns no pull requests at all** (which can also mean an admin withheld its access, since Teamwork Graph then returns empty results rather than an error), ReleaseGuard asks Jira directly, using the documented JQL **Development** field (listed in Atlassian's JQL fields reference):

```
issue in (<Done issue ids>) AND development[pullrequests].open > 0
```

- Endpoint: `POST /rest/api/3/search/jql` with `asUser()`; scope `read:jira-work` (no new scope).
- Ids are validated numeric Jira ids; at most 100 per analysis, one request.
- It only says which issues have an open pull request, with no titles or links. Findings then say "Jira's development information shows an open pull request" and point to the issue's Development panel; the UI states which source was used and why Teamwork Graph was not.
- Verified on the dev site: returns RD-6 (Done, open pull request in `yusbash03/releaseguard-demo`).
- If Teamwork Graph returned nothing and Jira finds open pull requests, Jira's answer is used and the UI says why; if Jira finds none too (or fails), the Teamwork Graph result stands.
- If both sources fail, the check is not evaluated and both reasons are shown.

Behaviour and limitations:
- **Optional.** Any failure (no site id, HTTP error, GraphQL `errors`, unexpected shape, network) makes the check **not evaluated** with the reason; the rest of the analysis is unchanged. Partial results are never used.
- **Silent empty results.** Teamwork Graph returns empty results, not an error, when a scope is missing or withheld by an admin. When no pull requests are found, the UI says so and suggests checking the app's Teamwork Graph access.
- **Needs a development tool.** Pull requests appear only if a tool such as GitHub (GitHub for Atlassian app) or Bitbucket is connected to the Jira site and the pull request, branch or commit mentions the issue key.
- **Preview API.** Breaking changes are possible with one month's notice (Teamwork Graph changelog).
- **Installation.** Apps with Teamwork Graph scopes must be installed by an organization admin.
- Pull request links are kept only if they are `https` URLs.

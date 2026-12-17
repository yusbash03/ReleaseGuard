# Security and data handling

## Permissions (scopes)

| Scope | Why |
|---|---|
| `read:jira-work` | Read the current project, its versions, issues and issue links; check the user's permissions (`mypermissions`); read back created records to verify them. |
| `write:jira-work` | User-confirmed remediation actions only: add a comment, create a remediation issue, link it to the finding's issue. |
| `storage:app` | Analysis history, action claims (duplicate prevention) and action history in Forge Key-Value Storage. |
| `read:graph:issue:jira` | Teamwork Graph (read-only): start the work item → pull request query from the release's Done issues. |
| `read:graph:pull-request:external` | Teamwork Graph (read-only): read pull requests linked to those issues (status, title, link). |

Adding a scope requires `forge deploy` (which triggers a major version) followed by `forge install --upgrade`, and site admins must approve the new scope.

## Authorisation

- **All Jira reads use `asUser()`.** Jira applies the current user's permissions, so a user only sees projects, versions and issues they can already see in Jira. `asApp()` is not used.
- **Project comes from the Forge context**, not the browser (`context.extension.project.id`). Resolver payloads are validated with zod `.strict()`, so a `projectId` in the payload is rejected.
- **Release ownership is checked.** Before analysing a release or returning its history, the backend confirms that the release belongs to the current project.
- **Ids are validated as numeric** before they are used in a URL or JQL, which prevents JQL injection.

## Remediation actions (Jira writes)

1. **Server-side finding check.** The browser sends only `{ releaseId, findingId, actionType }`. The backend re-runs the analysis on live Jira data and acts only if that finding still exists. All text written to Jira is built on the server from that finding, so the browser cannot inject content.
2. **Explicit confirmation.** The UI shows a server-built preview of the exact text. `executeAction` requires `confirmed: true` (zod `z.literal(true)`, strict object).
3. **Permission checks.** `GET /rest/api/3/mypermissions` (ADD_COMMENTS, CREATE_ISSUES, LINK_ISSUES) is checked before the buttons are shown and again before executing. The write itself runs with `asUser()`, so Jira enforces permissions a third time, and the change is attributed to the user in Jira.
4. **No duplicates.** An atomic Forge KVS claim (`keyPolicy: FAIL_IF_EXISTS`) per project/release/finding/action stops double execution. Succeeded and partially succeeded actions keep their claim; failed ones release it so the user can retry. Claims stuck "in progress" for more than 2 minutes are treated as abandoned.
5. **Verified results.** Created comments and issues are read back from Jira before success is reported. If an issue was created but a follow-up step (link, Fix version) failed, the result is "partially succeeded" and is never retried automatically, to avoid duplicate issues.

## Rovo agent

- **Inputs are untrusted.** Rovo action inputs are extracted by an LLM. They are validated with zod (types, length caps), the project key must match `^[A-Z][A-Z0-9_]{0,19}$` (or be a numeric id) before it is put in a URL, and release names are only compared with names returned by Jira, never sent to Jira.
- **No authorization from inputs.** Every Jira call uses `asUser()`, so the agent can only read what the chatting user can read. A project the user cannot see fails with NOT_FOUND or PERMISSION_DENIED.
- **Read-only.** Both actions are `actionVerb: GET`. They do not write Jira or Forge storage (chat analyses are not added to history).
- **Safe errors.** Expected errors return their user-facing message; unexpected errors return a generic message and are logged with ids and codes only.

## Teamwork Graph

- Queried with `asUser()`: results are permission-filtered for the current user.
- The site id used in ARIs comes from the Forge context, never from input; issue ids are numeric ids from Jira. Both are validated before use and passed as GraphQL variables, not concatenated into the query text.
- Pull request URLs are accepted only if they are `https`; the frontend also refuses to open any non-https link.
- Nothing from Teamwork Graph is stored. History entries keep only scores and counts.
- Installing an app with Teamwork Graph scopes requires an organization admin, who can also withhold individual scopes.

## Tenant isolation

Forge storage is isolated per app installation (one Atlassian site). Keys include project and release ids, so history is also separated per project and per release within a site.

## Data stored

| Data | Where | Retention |
|---|---|---|
| Analysis summaries: score, classification, readiness, counts, rules version, timestamp | Forge KVS | Last 20 per release; removed when the app is uninstalled (Forge storage behaviour) |
| Action executions: action type, finding id (category + issue key), requesting user's **Atlassian account id**, timestamp, status, resulting issue key and a short system-generated result message | Forge KVS | Last 50 per release |
| Action claims: the above execution record, or an "in progress" timestamp | Forge KVS | Kept so actions are not repeated |

No issue summaries, descriptions, user display names, emails or Confluence content are stored. **Personal data:** action records store Atlassian account ids. Before Marketplace submission, review Atlassian's personal data reporting requirements for apps that store account ids. Jira remains the source of truth and is read live on every analysis.

**Known consideration:** a stored score reflects the issues visible to the user who ran that analysis. Another user with narrower permissions can see that score (but not the issues behind it) under Activity.

## Logging

`src/infrastructure/logging/logger.ts` writes one JSON object per line. Only event names, error codes, HTTP statuses, counts, durations, numeric Jira ids and, for Teamwork Graph errors, the platform's error classification and field path (e.g. `NullValueInNonNullableField`, `i0/edges/0/node`) are logged. Never log issue content, user details, tokens or raw API responses.

## Error handling

Resolvers return safe, user-facing messages. Unexpected exceptions are logged with their error name only, and the browser receives a generic message.

## Frontend

The Custom UI runs in a sandboxed iframe under Forge's Content Security Policy. It has no egress permissions and loads no external resources. Links open through `router.open` using the `siteUrl` provided by Forge.

## Open items before Marketplace submission

- Review against Atlassian's current Marketplace security requirements and the Forge "Runs on Atlassian" criteria.
- Decide whether to show other users' stored scores (see the known consideration above).
- Data residency and privacy documentation (requires developer input).

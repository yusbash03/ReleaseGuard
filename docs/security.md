# Security and data handling

## Permissions (scopes)

| Scope | Why |
|---|---|
| `read:jira-work` | Read the current project, its versions, and the issues and issue links in a release. |
| `storage:app` | Store per-release analysis history in Forge Key-Value Storage. |

No write scopes are requested. ReleaseGuard cannot change anything in Jira yet. Adding a scope requires `forge deploy` (which triggers a major version) followed by `forge install --upgrade`, and site admins must approve the new scope.

## Authorisation

- **All Jira reads use `asUser()`.** Jira applies the current user's permissions, so a user only sees projects, versions and issues they can already see in Jira. `asApp()` is not used.
- **Project comes from the Forge context**, not the browser (`context.extension.project.id`). Resolver payloads are validated with zod `.strict()`, so a `projectId` in the payload is rejected.
- **Release ownership is checked.** Before analysing a release or returning its history, the backend confirms that the release belongs to the current project.
- **Ids are validated as numeric** before they are used in a URL or JQL, which prevents JQL injection.

## Tenant isolation

Forge storage is isolated per app installation (one Atlassian site). Keys include project and release ids, so history is also separated per project and per release within a site.

## Data stored

| Data | Where | Retention |
|---|---|---|
| Analysis summaries: score, classification, readiness, counts, rules version, timestamp | Forge KVS | Last 20 per release; removed when the app is uninstalled (Forge storage behaviour) |

No issue summaries, descriptions, user names, account ids or Confluence content are stored. Jira remains the source of truth and is read live on every analysis.

**Known consideration:** a stored score reflects the issues visible to the user who ran that analysis. Another user with narrower permissions can see that score (but not the issues behind it) under Activity.

## Logging

`src/infrastructure/logging/logger.ts` writes one JSON object per line. Only event names, error codes, HTTP statuses, counts, durations and numeric Jira ids are logged. Never log issue content, user details, tokens or raw API responses.

## Error handling

Resolvers return safe, user-facing messages. Unexpected exceptions are logged with their error name only, and the browser receives a generic message.

## Frontend

The Custom UI runs in a sandboxed iframe under Forge's Content Security Policy. It has no egress permissions and loads no external resources. Links open through `router.open` using the `siteUrl` provided by Forge.

## Open items before Marketplace submission

- Review against Atlassian's current Marketplace security requirements and the Forge "Runs on Atlassian" criteria.
- Decide whether to show other users' stored scores (see the known consideration above).
- Data residency and privacy documentation (requires developer input).

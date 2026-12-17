# Testing

```bash
npm test            # run once
npm run test:watch  # watch mode
npm run check       # typecheck + lint + tests
```

Tests use Vitest and live in `tests/`. They exercise real code with fake I/O (an in-memory key-value store and a scriptable fake of `requestJira`). There is no mocking of the code under test.

## Coverage by area

| File | What it verifies |
|---|---|
| `tests/unit/riskEngine.test.ts` | Zero/low/moderate/high/critical bands and exact boundaries; score cap at 100 with uncapped total kept; multiple simultaneous risks; no double counting (one priority finding per issue, one blocked finding per issue with all blockers as evidence, duplicate issues); resolved and unknown-status issues excluded; overdue needs a due date strictly in the past; done or unknown blockers ignored; not-evaluated checks never produce findings; unmerged pull requests on Done issues (open and draft flagged, merged and declined ignored, one finding per issue, unresolved issues ignored, missing display id or URL, not evaluated with reason when Teamwork Graph is unavailable, "none found" caveat, truncation); truncation makes readiness "at risk"; evidence links and recommendations. |
| `tests/unit/dependencyGraph.test.ts` | Blocked dependency in/outside the release; resolved dependency; duplicate links; longest chain across multiple dependencies; circular links terminate; missing link metadata. |
| `tests/unit/resolverSecurity.test.ts` | Payload validation (missing, non-numeric, JQL injection, wrong type, client-supplied projectId); project read only from Forge context; error envelope hides internal details; permission-denied passthrough. |
| `tests/integration/jiraRepository.test.ts` | Successful mapping; link direction ("is blocked by" only); version offset pagination; search token pagination and JQL; truncation; HTTP 429 retry then success; retry budget exhausted; 401/403/404/500 mapping; invalid response shape; network failure. |
| `tests/integration/actionService.test.ts` | Preview built from the live finding with no writes; stale finding rejected; comment sent as the exact previewed ADF, verified and recorded with the requester; duplicate action refused; two simultaneous requests run once; permission denied before any write; failed write reported as failed, recorded, and retryable; remediation issue created as Task with label, Fix version and link; Fix-version rejection retried and reported as partial; failed link is partial and never creates a second issue; no link permission is reported; execute payload validation (missing/false confirmation, unknown action, malformed finding id, client-supplied text). |
| `tests/unit/rovoActions.test.ts` | Rovo action handlers: project key from input, fallback to `payload.context.jira` (key or id), input preferred over context, blank inputs, missing project asks for a key, invalid types and oversized values rejected, malformed context ignored, AppError relayed with code, unexpected errors hidden. |
| `tests/integration/releaseAssistantService.test.ts` | Agent service on fake Jira: next unreleased release chosen by default; absolute evidence links; not-evaluated checks reported; read-only (no history written); case-insensitive release names and lowercase project keys; unknown release lists the valid names; malformed project keys rejected before any Jira call; 404/403 projects; site URL failure falls back to relative links; findings capped at 10, highest points first; project with no unreleased releases. |
| `tests/integration/developmentRepository.test.ts` | Teamwork Graph repository on a fake GraphQL endpoint: work item ARIs, aliases and operation name; mapping of linked pull requests; batches of 10; 100-issue cap with truncation; no request without Done issues; https-only links, status normalisation, missing titles; malformed nodes; malformed site or issue ids never queried; HTTP 401/403/429/500, GraphQL errors, bad shape, network failure and later-batch failure all become "unavailable". Cloud id from `cloudId` or `installContext`. |
| `tests/integration/jiraDevelopmentRepository.test.ts` | Jira fallback: exact JQL (`issue in (...) AND development[pullrequests].open > 0`), non-numeric ids never reach JQL, 100-id cap and truncation, Jira errors become "unavailable". `withFallback`: Teamwork Graph used when available without calling Jira; fallback records why Teamwork Graph was not used; an empty Teamwork Graph result is double-checked with Jira (Jira used only if it finds open pull requests); both reasons combined when both fail. Logging of Teamwork Graph errors contains classification and path only, never the message. |
| `tests/integration/releaseService.test.ts` | End-to-end analysis on fake Jira data; history stored without Jira content; previous-analysis tracking; history cap; storage failure returns analysis plus warning; cross-project release rejected; Jira permission error surfaced; history isolation per project/release; release ordering. |

## Not covered by automated tests

- The React frontend (verified by typecheck, production build and manual testing in Jira).
- Rovo's LLM behaviour (which action it picks, how it phrases results): verified manually in Rovo Chat.
- Real Jira responses: verified manually against the development installation (see IMPLEMENTATION_STATUS.md).

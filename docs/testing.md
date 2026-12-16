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
| `tests/unit/riskEngine.test.ts` | Zero/low/moderate/high/critical bands and exact boundaries; score cap at 100 with uncapped total kept; multiple simultaneous risks; no double counting (one priority finding per issue, one blocked finding per issue with all blockers as evidence, duplicate issues); resolved and unknown-status issues excluded; overdue needs a due date strictly in the past; done or unknown blockers ignored; not-evaluated checks never produce findings; truncation makes readiness "at risk"; evidence links and recommendations. |
| `tests/unit/dependencyGraph.test.ts` | Blocked dependency in/outside the release; resolved dependency; duplicate links; longest chain across multiple dependencies; circular links terminate; missing link metadata. |
| `tests/unit/resolverSecurity.test.ts` | Payload validation (missing, non-numeric, JQL injection, wrong type, client-supplied projectId); project read only from Forge context; error envelope hides internal details; permission-denied passthrough. |
| `tests/integration/jiraRepository.test.ts` | Successful mapping; link direction ("is blocked by" only); version offset pagination; search token pagination and JQL; truncation; HTTP 429 retry then success; retry budget exhausted; 401/403/404/500 mapping; invalid response shape; network failure. |
| `tests/integration/releaseService.test.ts` | End-to-end analysis on fake Jira data; history stored without Jira content; previous-analysis tracking; history cap; storage failure returns analysis plus warning; cross-project release rejected; Jira permission error surfaced; history isolation per project/release; release ordering. |

## Not covered by automated tests

- The React frontend (verified by typecheck, production build and manual testing in Jira).
- Real Jira responses: verified manually against the development installation (see IMPLEMENTATION_STATUS.md).

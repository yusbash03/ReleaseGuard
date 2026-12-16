# Architecture

ReleaseGuard AI is a single Atlassian Forge app: a Custom UI React frontend and a TypeScript backend of Forge functions. There is no external backend or database.

## Runtime view

```
Jira project page (iframe)                 Forge platform                    Jira Cloud
┌──────────────────────────┐  invoke()   ┌────────────────────────┐  asUser()  ┌──────────────┐
│ static/releaseguard       │ ──────────▶ │ resolver (src/index.ts)│ ─────────▶ │ REST API v3  │
│ React 16 + TypeScript     │ ◀────────── │ ReleaseService          │ ◀───────── │              │
└──────────────────────────┘  envelope   │  ├ risk engine (pure)   │            └──────────────┘
                                          │  └ Forge KVS (history)  │
                                          └────────────────────────┘
```

Rovo Chat uses a second path into the same services: the `rovo:agent` module calls the `action` functions in `src/rovo/actions.ts`, which use `ReleaseAssistantService` → `ReleaseService` → the same risk engine. One engine serves both the page and the agent, so they always agree.

1. The page is a `jira:projectPage` module. Forge tells the backend which project it is open in (`context.extension.project`); the browser never supplies the project.
2. The frontend calls resolvers with `invoke()` from `@forge/bridge`. It never calls Atlassian APIs directly.
3. Resolvers validate input with zod, call `ReleaseService`, and return a `{ ok, data } | { ok: false, error }` envelope.
4. `ReleaseService` reads Jira through `JiraRepository` using `asUser()`, so Jira enforces the current user's permissions on every call.
5. The pure risk engine scores the release. A content-free summary is saved to Forge Key-Value Storage for history.

## Code layout (backend)

| Layer | Path | Responsibility |
|---|---|---|
| Contracts | `src/shared/contracts.ts` | DTOs shared with the frontend (copied at build time). Types only, no imports. |
| Domain | `src/domain/` | `riskRules.ts` (all weights, bands, priority names, link types), `riskEngine.ts` (deterministic scoring), `dependencyGraph.ts`. No I/O. |
| Application | `src/application/` | `releaseService.ts` (use cases), `actionService.ts` (confirmed Jira writes), `releaseAssistantService.ts` (Rovo agent: resolves project keys and release names, read-only), `container.ts` (composition root: wires real Forge APIs). |
| Infrastructure | `src/infrastructure/` | `jira/` (client with retry/error mapping, zod response schemas, mappers, repository), `teamworkGraph/` (linked pull requests via the Teamwork Graph API), `storage/` (KVS history and actions), `logging/`. |
| Presentation | `src/resolvers/`, `src/validation/`, `src/rovo/`, `src/index.ts` | Context extraction, payload validation, error envelope, resolver registration; Rovo action handlers. |

The frontend mirrors this: `services/api.ts` (only gateway to the backend), `hooks/` (state), `pages/` and `components/` (rendering only), `utils/format.ts` (labels).

## Key decisions

- **Deterministic scoring, no AI in the score.** `riskScore = min(100, Σ finding points)`. Rules are versioned (`ANALYSIS_VERSION`) and stored with every history entry.
- **No double counting.** Findings are keyed `${category}:${issueKey}`. An issue gets at most one priority finding (critical outranks high) and at most one blocked-dependency finding (all blockers listed as evidence). Different problems on the same issue (e.g. critical and overdue) are counted separately because they need different fixes.
- **Unsupported checks are reported, not guessed.** Approvals, release requirements and documentation consistency need a project-level definition that does not exist yet, so they are returned as `not_evaluated`.
- **Only explicit Jira links create dependencies.** Only the "Blocks" link type (configurable in `BLOCKING_LINK_TYPE_NAMES`) is used. Link direction: in issue A, an entry with `inwardIssue: B` means "A is blocked by B".
- **Shared contracts by copy.** react-scripts cannot import outside `src/`, so `scripts/sync-contracts.js` copies the contracts before each build. This avoids hand-maintained duplicates.
- **Errors as values.** Errors thrown from a Forge resolver reach the browser as an opaque failure, so resolvers return an envelope with a safe message and a machine-readable code.
- **History without content.** Stored entries contain scores, counts and timestamps only, so stored data can never reveal issues another user cannot see.
- **Optional data sources degrade, they never break.** Teamwork Graph (pull requests) is optional: if it fails, its check is reported as not evaluated with the reason and everything else still works.
- **The Rovo agent is read-only.** Chat answers reuse the deterministic analysis and never write history or change Jira; Jira changes need the page's preview-and-confirm flow. AI phrases the answer but never produces the score.
- **React 16 + CSS instead of Atlaskit components.** Current Atlaskit packages require React 18. Styles mirror Atlassian Design System tokens. Upgrading to React 18 + Atlaskit is a candidate follow-up.

## Jira endpoints used

See [api-integrations.md](api-integrations.md).

import Resolver from '@forge/resolver';
import { createActionService, createReleaseService } from './application/container';
import { getAccountIdFromContext, getCloudIdFromContext, getProjectIdFromContext } from './resolvers/context';
import { handle } from './resolvers/handle';
import { getHealth } from './resolvers/health.resolver';
import { actionPayloadSchema, executeActionPayloadSchema, parsePayload, releaseIdPayloadSchema } from './validation/schemas';

/**
 * Backend entry point.
 *
 * `manifest.yml` points the `resolver` function at `index.handler`, which is
 * the `handler` export below. The Forge CLI compiles this TypeScript during
 * `forge deploy` / `forge tunnel`.
 *
 * Each `resolver.define(name, fn)` registers a function the frontend calls
 * with `invoke(name, payload)`. Every resolver:
 *   1. reads the project from the trusted Forge context (never the payload),
 *   2. validates the payload with zod,
 *   3. delegates to the ReleaseService,
 *   4. returns a `ResolverResult` envelope via `handle()`.
 */
const resolver = new Resolver();

resolver.define('getHealth', ({ context }) => handle('getHealth', () => getHealth(context)));

/** The Jira project this page is open in. */
resolver.define('getProject', ({ context }) =>
  handle('getProject', () => createReleaseService(getCloudIdFromContext(context)).getProject(getProjectIdFromContext(context)))
);

/** All versions (releases) of the current project. */
resolver.define('listReleases', ({ context }) =>
  handle('listReleases', () => createReleaseService(getCloudIdFromContext(context)).listReleases(getProjectIdFromContext(context)))
);

/** One release's metadata and issues. Payload: { releaseId }. */
resolver.define('getReleaseDetails', ({ context, payload }) =>
  handle('getReleaseDetails', () => {
    const { releaseId } = parsePayload(releaseIdPayloadSchema, payload);
    return createReleaseService(getCloudIdFromContext(context)).getReleaseDetails(getProjectIdFromContext(context), releaseId);
  })
);

/** Runs the deterministic risk analysis and records it in history. Payload: { releaseId }. */
resolver.define('analyzeRelease', ({ context, payload }) =>
  handle('analyzeRelease', () => {
    const { releaseId } = parsePayload(releaseIdPayloadSchema, payload);
    return createReleaseService(getCloudIdFromContext(context)).analyzeRelease(getProjectIdFromContext(context), releaseId);
  })
);

/** Past analysis results for a release (scores and counts only). Payload: { releaseId }. */
resolver.define('getAnalysisHistory', ({ context, payload }) =>
  handle('getAnalysisHistory', () => {
    const { releaseId } = parsePayload(releaseIdPayloadSchema, payload);
    return createReleaseService(getCloudIdFromContext(context)).getAnalysisHistory(getProjectIdFromContext(context), releaseId);
  })
);

// ---------------------------------------------------------------------------
// Remediation actions (user-confirmed Jira changes; see ActionService)
// ---------------------------------------------------------------------------

/** The user's action permissions and the release's action history. Payload: { releaseId }. */
resolver.define('getActionAvailability', ({ context, payload }) =>
  handle('getActionAvailability', () => {
    const { releaseId } = parsePayload(releaseIdPayloadSchema, payload);
    return createActionService(getCloudIdFromContext(context)).getAvailability(getProjectIdFromContext(context), releaseId);
  })
);

/** Exactly what an action would write, for the user to confirm. Changes nothing. Payload: { releaseId, findingId, actionType }. */
resolver.define('previewAction', ({ context, payload }) =>
  handle('previewAction', () => {
    const { releaseId, findingId, actionType } = parsePayload(actionPayloadSchema, payload);
    return createActionService(getCloudIdFromContext(context)).preview(getProjectIdFromContext(context), releaseId, findingId, actionType);
  })
);

/** Executes a confirmed action. Payload: { releaseId, findingId, actionType, confirmed: true }. */
resolver.define('executeAction', ({ context, payload }) =>
  handle('executeAction', () => {
    const { releaseId, findingId, actionType } = parsePayload(executeActionPayloadSchema, payload);
    return createActionService(getCloudIdFromContext(context)).execute(getProjectIdFromContext(context), releaseId, findingId, actionType, getAccountIdFromContext(context));
  })
);

export const handler = resolver.getDefinitions();

// ---------------------------------------------------------------------------
// Rovo agent actions (manifest `action` modules). Read-only; see src/rovo.
// ---------------------------------------------------------------------------
export { getReleaseRiskAction, listReleasesAction } from './rovo/actions';

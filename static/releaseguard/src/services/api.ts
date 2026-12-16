import { invoke, router, view } from '@forge/bridge';
import type {
  ActionAvailability,
  ActionExecution,
  ActionPreview,
  AnalysisHistoryEntry,
  ErrorCode,
  HealthResponse,
  ProjectSummary,
  ReleaseAnalysis,
  ReleaseDetails,
  ReleaseSummary,
  RemediationActionType,
  ResolverResult,
} from '../types/contracts';

/**
 * The frontend's only gateway to the backend.
 *
 * Components and hooks call these functions; they never call `invoke` (or any
 * Atlassian API) directly. Every resolver returns a `ResolverResult` envelope;
 * this module unwraps it and throws an `ApiError` on failure so callers can
 * use ordinary try/catch.
 */

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * `invoke` returns either the resolver's value or `{ body, metadata }` when
 * metadata options are passed. We never pass metadata, but unwrap defensively.
 */
function unwrap<T extends object>(response: T | { body: T }): T {
  return 'body' in response ? response.body : response;
}

async function call<T>(functionKey: string, payload?: Record<string, string | boolean>): Promise<T> {
  let result: ResolverResult<T>;
  try {
    result = unwrap(await invoke<ResolverResult<T>>(functionKey, payload));
  } catch (error) {
    // invoke itself failed: the function crashed, timed out or is unreachable.
    console.error(`Resolver ${functionKey} failed`, error);
    throw new ApiError('INTERNAL_ERROR', 'ReleaseGuard could not reach its backend. Please reload the page and try again.');
  }
  if (!result.ok) {
    throw new ApiError(result.error.code, result.error.message);
  }
  return result.data;
}

export const api = {
  getHealth: () => call<HealthResponse>('getHealth'),
  getProject: () => call<ProjectSummary>('getProject'),
  listReleases: () => call<ReleaseSummary[]>('listReleases'),
  getReleaseDetails: (releaseId: string) => call<ReleaseDetails>('getReleaseDetails', { releaseId }),
  analyzeRelease: (releaseId: string) => call<ReleaseAnalysis>('analyzeRelease', { releaseId }),
  getAnalysisHistory: (releaseId: string) => call<AnalysisHistoryEntry[]>('getAnalysisHistory', { releaseId }),
  getActionAvailability: (releaseId: string) => call<ActionAvailability>('getActionAvailability', { releaseId }),
  previewAction: (releaseId: string, findingId: string, actionType: RemediationActionType) =>
    call<ActionPreview>('previewAction', { releaseId, findingId, actionType }),
  /** Only call after the user confirmed the preview; the backend requires `confirmed: true`. */
  executeAction: (releaseId: string, findingId: string, actionType: RemediationActionType) =>
    call<ActionExecution>('executeAction', { releaseId, findingId, actionType, confirmed: true }),
};

/** Opens a Jira/Confluence record (relative path such as "/browse/RG-1") in a new tab. */
export async function openInProduct(path: string): Promise<void> {
  const context = await view.getContext();
  // siteUrl comes from Forge (e.g. https://your-site.atlassian.net), never from user input.
  // An absolute path (a pull request URL, already limited to https by the
  // backend) is kept as is; Jira asks the user before leaving the site.
  const url = new URL(path, context.siteUrl);
  if (url.protocol !== 'https:') {
    throw new Error('Only https links can be opened.');
  }
  await router.open(url.toString());
}

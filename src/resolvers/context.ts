import { AppError } from '../shared/errors';

/**
 * Reads trusted values from the Forge invocation context.
 *
 * The context is supplied by the Forge platform, not by the browser, so the
 * frontend cannot forge it. For a `jira:projectPage` module, Forge puts the
 * project the page is open in at `context.extension.project`.
 */

/** The subset of the Forge resolver context we read (typed loosely by @forge/resolver). */
export interface ForgeContextLike {
  [key: string]: unknown;
}

export function getProjectIdFromContext(context: ForgeContextLike): string {
  const extension = context.extension as { project?: { id?: unknown } } | undefined;
  const id = extension?.project?.id;
  if ((typeof id === 'string' || typeof id === 'number') && /^\d{1,18}$/.test(String(id))) {
    return String(id);
  }
  throw new AppError('NO_PROJECT_CONTEXT', 'Open ReleaseGuard from a Jira project to use this feature.');
}

const CLOUD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The Atlassian site's cloud id, needed to build Teamwork Graph ARIs.
 *
 * Read from the platform-supplied context: `cloudId` (resolver context) or
 * `installContext`, an ARI such as "ari:cloud:jira::site/<cloudId>" (present
 * in every Forge function context, including Rovo actions). Returns null
 * when absent, so callers can degrade gracefully instead of failing.
 */
export function getCloudIdFromContext(context: ForgeContextLike | undefined): string | null {
  if (!context) {
    return null;
  }
  if (typeof context.cloudId === 'string' && CLOUD_ID.test(context.cloudId)) {
    return context.cloudId;
  }
  const installContext = context.installContext;
  if (typeof installContext === 'string') {
    const match = /^ari:cloud:[a-z-]+::site\/([0-9a-f-]{36})$/i.exec(installContext);
    if (match?.[1] && CLOUD_ID.test(match[1])) {
      return match[1];
    }
  }
  return null;
}

export function getEnvironmentType(context: ForgeContextLike): string {
  return typeof context.environmentType === 'string' ? context.environmentType : 'UNKNOWN';
}

/**
 * The Atlassian account id of the user who made this request. Supplied by
 * Forge, so it cannot be spoofed by the browser.
 */
export function getAccountIdFromContext(context: ForgeContextLike): string {
  const accountId = context.accountId;
  if (typeof accountId === 'string' && /^[A-Za-z0-9:_-]{1,128}$/.test(accountId)) {
    return accountId;
  }
  throw new AppError('PERMISSION_DENIED', 'ReleaseGuard could not identify your Atlassian account. Please log in and try again.');
}

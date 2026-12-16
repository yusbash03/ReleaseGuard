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

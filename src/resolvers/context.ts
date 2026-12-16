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

import type { ResolverResult } from '../shared/contracts';
import { AppError } from '../shared/errors';
import { logger } from '../infrastructure/logging/logger';

/**
 * Wraps a resolver so it always returns a `ResolverResult` envelope.
 *
 * - Success: `{ ok: true, data }`.
 * - AppError: `{ ok: false, error: { code, message } }` with its safe message.
 * - Anything else (a bug): logged, and a generic message is returned so no
 *   internal detail leaks to the browser.
 */
export async function handle<T>(name: string, fn: () => Promise<T> | T): Promise<ResolverResult<T>> {
  const startedAt = Date.now();
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (error) {
    const durationMs = Date.now() - startedAt;
    if (error instanceof AppError) {
      logger.warn('resolver.failed', { resolver: name, code: error.code, durationMs });
      return { ok: false, error: { code: error.code, message: error.message } };
    }
    logger.error('resolver.crashed', {
      resolver: name,
      errorName: error instanceof Error ? error.name : typeof error,
      durationMs,
    });
    return { ok: false, error: { code: 'INTERNAL_ERROR', message: 'Something went wrong in ReleaseGuard. Please try again.' } };
  }
}

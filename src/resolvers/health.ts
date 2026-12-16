import type { Request } from '@forge/resolver';
import type { HealthResponse } from '../types/health';

/** Application metadata reported by the health check. */
const APPLICATION_NAME = 'ReleaseGuard AI';
const APPLICATION_VERSION = '0.1.0';

/**
 * Reads the Forge environment type (DEVELOPMENT, STAGING or PRODUCTION) from
 * the resolver request context.
 *
 * Forge adds `environmentType` to the context of every resolver call. The
 * @forge/resolver types describe the context as a loose `{ [key]: any }`
 * object, so we check the value is really a string before trusting it.
 */
function getEnvironmentType(request: Request): string {
  const environmentType: unknown = request.context.environmentType;
  return typeof environmentType === 'string' ? environmentType : 'UNKNOWN';
}

/**
 * `getHealth` resolver: lets the frontend confirm it can reach the backend.
 *
 * It makes no product API calls and needs no extra scopes.
 */
export function getHealth(request: Request): HealthResponse {
  return {
    success: true,
    application: APPLICATION_NAME,
    version: APPLICATION_VERSION,
    environment: getEnvironmentType(request),
    message: 'ReleaseGuard backend is connected.',
    timestamp: new Date().toISOString(),
  };
}

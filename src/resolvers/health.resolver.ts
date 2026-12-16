import type { HealthResponse } from '../shared/contracts';
import { getEnvironmentType, type ForgeContextLike } from './context';

export const APPLICATION_NAME = 'ReleaseGuard AI';
export const APPLICATION_VERSION = '0.2.0';

/** `getHealth`: lets the frontend confirm it can reach the backend. No API calls. */
export function getHealth(context: ForgeContextLike): HealthResponse {
  return {
    success: true,
    application: APPLICATION_NAME,
    version: APPLICATION_VERSION,
    environment: getEnvironmentType(context),
    message: 'ReleaseGuard backend is connected.',
    timestamp: new Date().toISOString(),
  };
}

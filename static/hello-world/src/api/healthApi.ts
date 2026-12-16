import { invoke } from '@forge/bridge';
import type { HealthResponse } from '../types/health';

/**
 * `invoke` returns `InvokeResponse<T>`, which is either:
 *   - the resolver's return value `T` itself (the normal case), or
 *   - `{ body: T, metadata }` when the caller passes `metadata` options
 *     (for example to receive rate-limit information).
 * This helper returns the plain value in both cases, so callers never have
 * to care which shape came back.
 */
function unwrapInvokeResponse<T extends object>(response: T | { body: T }): T {
  // HealthResponse (and our other DTOs) never have a top-level `body` field,
  // so its presence means we received the metadata-wrapped form.
  return 'body' in response ? response.body : response;
}

/**
 * Asks the backend whether it is reachable and healthy.
 *
 * `invoke` (from @forge/bridge) is how a Custom UI frontend calls a backend
 * resolver function. The first argument must match the name used in
 * `resolver.define(...)` in the backend (`src/index.ts`).
 *
 * Keeping backend calls in this `api` folder, rather than inside React
 * components, keeps components focused on rendering (see AGENTS.md).
 */
export async function fetchHealth(): Promise<HealthResponse> {
  // The type parameter tells TypeScript what shape the resolver returns.
  // It is NOT checked at runtime, which is why the backend and frontend DTOs
  // must be kept in sync.
  const response = await invoke<HealthResponse>('getHealth');
  return unwrapInvokeResponse(response);
}

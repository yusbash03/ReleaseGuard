import Resolver from '@forge/resolver';
import { getHealth } from './resolvers/health';
import type { HealthResponse } from './types/health';

/**
 * Backend entry point.
 *
 * `manifest.yml` points the `resolver` function at `index.handler`, which the
 * Forge CLI resolves to the `handler` export of this file. The Forge CLI
 * compiles TypeScript itself during `forge deploy` / `forge tunnel`, so there
 * is no separate build step for the backend.
 *
 * Each `resolver.define(name, fn)` call registers a function that the
 * frontend can call with `invoke(name)` from @forge/bridge. Keep the actual
 * logic in `src/resolvers/` and only wire things together here.
 */
const resolver = new Resolver();

// The generic (`<HealthResponse>`) checks that the function returns the DTO
// shape the frontend expects.
resolver.define<HealthResponse>('getHealth', getHealth);

export const handler = resolver.getDefinitions();

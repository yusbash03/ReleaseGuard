/**
 * Data Transfer Object (DTO) returned by the `getHealth` resolver.
 *
 * IMPORTANT: keep this in sync with `static/hello-world/src/types/health.ts`
 * in the frontend. The frontend and backend are built separately and
 * react-scripts does not allow imports from outside its own `src` folder,
 * so the type is duplicated on purpose.
 */
export interface HealthResponse {
  /** True when the backend handled the request successfully. */
  success: boolean;
  /** Human-readable application name. */
  application: string;
  /** Application version string, e.g. "0.1.0". */
  version: string;
  /** Forge environment the app is running in, e.g. "DEVELOPMENT". */
  environment: string;
  /** Short status message to show in the UI. */
  message: string;
  /** ISO-8601 timestamp of when the backend produced this response. */
  timestamp: string;
}

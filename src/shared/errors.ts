import type { ErrorCode } from './contracts';

/**
 * The single error type thrown inside ReleaseGuard's backend.
 *
 * `message` must be safe to show to end users: never put tokens, raw API
 * response bodies or other sensitive data in it. Technical detail for
 * debugging goes in `cause`, which is logged but never sent to the browser.
 * `httpStatus` is set when the error came from an HTTP response, so callers
 * can react to specific statuses (e.g. retry a create without an optional
 * field after HTTP 400).
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly httpStatus: number | undefined;

  constructor(code: ErrorCode, message: string, options?: { cause?: unknown; httpStatus?: number }) {
    super(message, options);
    this.name = 'AppError';
    this.code = code;
    this.httpStatus = options?.httpStatus;
  }
}

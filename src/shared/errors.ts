import type { ErrorCode } from './contracts';

/**
 * The single error type thrown inside ReleaseGuard's backend.
 *
 * `message` must be safe to show to end users: never put tokens, raw API
 * response bodies or other sensitive data in it. Technical detail for
 * debugging goes in `cause`, which is logged but never sent to the browser.
 */
export class AppError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'AppError';
    this.code = code;
  }
}

import type { Route } from '@forge/api';
import type { z } from 'zod';
import { AppError } from '../../shared/errors';
import { logger } from '../logging/logger';

/**
 * Thin, testable wrapper around Forge's `requestJira`.
 *
 * Responsibilities:
 *   - send JSON requests,
 *   - retry a limited number of times on rate limiting (HTTP 429) and
 *     temporary unavailability (HTTP 503),
 *   - translate HTTP failures into AppErrors with safe messages,
 *   - validate response bodies against a zod schema so the rest of the code
 *     can trust their shape.
 *
 * The actual HTTP function is injected. Production code passes
 * `asUser().requestJira`, so every call runs with the CURRENT USER's Jira
 * permissions; tests pass a fake.
 */

/** Minimal response shape we rely on (a subset of Forge's APIResponse). */
export interface JiraHttpResponse {
  ok: boolean;
  status: number;
  headers: { get: (name: string) => string | null };
  json: () => Promise<unknown>;
}

export type JiraRequestFn = (route: Route, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<JiraHttpResponse>;

export interface JiraClientOptions {
  /** How many times to retry after a 429/503 (default 2). */
  maxRetries?: number;
  /** Upper bound for a single wait, in ms (default 5000), to stay inside the function timeout. */
  maxRetryDelayMs?: number;
  /** Injected for tests so they don't really wait. */
  sleep?: (ms: number) => Promise<void>;
}

const RETRYABLE_STATUSES = new Set([429, 503]);

export class JiraClient {
  private readonly maxRetries: number;
  private readonly maxRetryDelayMs: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(
    private readonly request: JiraRequestFn,
    options: JiraClientOptions = {}
  ) {
    this.maxRetries = options.maxRetries ?? 2;
    this.maxRetryDelayMs = options.maxRetryDelayMs ?? 5000;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  /** GET a Jira endpoint and validate the JSON body. */
  get<T>(route: Route, schema: z.ZodType<T>): Promise<T> {
    return this.send(route, schema, { method: 'GET' });
  }

  /** POST a JSON body to a Jira endpoint and validate the JSON response. */
  post<T>(route: Route, body: unknown, schema: z.ZodType<T>): Promise<T> {
    return this.send(route, schema, { method: 'POST', body: JSON.stringify(body) });
  }

  /**
   * POST to an endpoint that returns no useful body (e.g. creating an issue
   * link returns 201 with an empty body). Resolves once Jira reports success.
   */
  async postNoContent(route: Route, body: unknown): Promise<void> {
    await this.send(route, null, { method: 'POST', body: JSON.stringify(body) });
  }

  private async send<T>(route: Route, schema: z.ZodType<T>, init: { method: string; body?: string }): Promise<T>;
  private async send(route: Route, schema: null, init: { method: string; body?: string }): Promise<void>;
  private async send<T>(route: Route, schema: z.ZodType<T> | null, init: { method: string; body?: string }): Promise<T | void> {
    const requestInit = {
      ...init,
      headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    };

    for (let attempt = 0; ; attempt += 1) {
      let response: JiraHttpResponse;
      try {
        response = await this.request(route, requestInit);
      } catch (cause) {
        // Network-level failure (no HTTP status at all).
        logger.error('jira.request.network_error', { method: init.method, attempt });
        throw new AppError('UPSTREAM_ERROR', 'Could not reach Jira. Please try again.', { cause });
      }

      if (RETRYABLE_STATUSES.has(response.status) && attempt < this.maxRetries) {
        const delay = this.retryDelay(response, attempt);
        logger.warn('jira.request.retry', { status: response.status, attempt, delayMs: delay });
        await this.sleep(delay);
        continue;
      }

      if (!response.ok) {
        logger.warn('jira.request.failed', { method: init.method, status: response.status });
        throw toAppError(response.status);
      }

      if (schema === null) {
        return;
      }

      let body: unknown;
      try {
        body = await response.json();
      } catch (cause) {
        throw new AppError('UPSTREAM_ERROR', 'Jira returned a response ReleaseGuard could not read.', { cause });
      }

      const parsed = schema.safeParse(body);
      if (!parsed.success) {
        logger.error('jira.response.invalid_shape', { issueCount: parsed.error.issues.length });
        throw new AppError('UPSTREAM_ERROR', 'Jira returned data in an unexpected format.', { cause: parsed.error });
      }
      return parsed.data;
    }
  }

  /**
   * Uses Jira's Retry-After header (seconds) when present, otherwise
   * exponential backoff (1s, 2s, ...). Always capped by maxRetryDelayMs.
   */
  private retryDelay(response: JiraHttpResponse, attempt: number): number {
    const retryAfterSeconds = Number(response.headers.get('Retry-After'));
    const fromHeader = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0 ? retryAfterSeconds * 1000 : 0;
    const backoff = 1000 * 2 ** attempt;
    return Math.min(this.maxRetryDelayMs, fromHeader || backoff);
  }
}

/** Maps an HTTP status to a safe, user-facing AppError. */
export function toAppError(status: number): AppError {
  const options = { httpStatus: status };
  if (status === 401 || status === 403) {
    return new AppError('PERMISSION_DENIED', 'You do not have permission to access this Jira data.', options);
  }
  if (status === 404) {
    return new AppError('NOT_FOUND', 'The requested Jira item was not found, or you do not have access to it.', options);
  }
  if (status === 429) {
    return new AppError('RATE_LIMITED', 'Jira is rate-limiting requests. Please wait a minute and try again.', options);
  }
  return new AppError('UPSTREAM_ERROR', `Jira returned an error (HTTP ${status}). Please try again.`, options);
}

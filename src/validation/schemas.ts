import { z } from 'zod';
import type { ReleaseIdPayload } from '../shared/contracts';
import { AppError } from '../shared/errors';

/**
 * Runtime validation for resolver payloads.
 *
 * TypeScript types disappear at runtime, and anyone can call a resolver with
 * any payload, so every input is validated here before use. `.strict()`
 * rejects unexpected properties, including attempts to pass a projectId:
 * the project always comes from the trusted Forge context.
 */

/** Jira ids are numeric strings (validating this also prevents JQL injection). */
const jiraId = z.string().regex(/^\d{1,18}$/, 'must be a numeric Jira id');

export const releaseIdPayloadSchema: z.ZodType<ReleaseIdPayload> = z.object({ releaseId: jiraId }).strict();

/** Parses a payload or throws an INVALID_INPUT AppError. */
export function parsePayload<T>(schema: z.ZodType<T>, payload: unknown): T {
  const result = schema.safeParse(payload ?? {});
  if (!result.success) {
    throw new AppError('INVALID_INPUT', 'The request was not valid.', { cause: result.error });
  }
  return result.data;
}

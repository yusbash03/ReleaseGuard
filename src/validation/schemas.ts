import { z } from 'zod';
import type { ActionPayload, ExecuteActionPayload, ReleaseIdPayload } from '../shared/contracts';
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

/** Finding ids are `${category}:${issueKey}`, e.g. "overdue_task:RD-3". */
const findingId = z.string().regex(/^[a-z_]{1,64}:[A-Z][A-Z0-9_]{0,19}-\d{1,10}$/, 'must be a ReleaseGuard finding id');
const actionType = z.enum(['add_comment', 'create_remediation_issue']);

export const actionPayloadSchema: z.ZodType<ActionPayload> = z.object({ releaseId: jiraId, findingId, actionType }).strict();

/** `confirmed` must be literally true: the user approved the exact preview. */
export const executeActionPayloadSchema: z.ZodType<ExecuteActionPayload> = z
  .object({ releaseId: jiraId, findingId, actionType, confirmed: z.literal(true) })
  .strict();

/** Parses a payload or throws an INVALID_INPUT AppError. */
export function parsePayload<T>(schema: z.ZodType<T>, payload: unknown): T {
  const result = schema.safeParse(payload ?? {});
  if (!result.success) {
    throw new AppError('INVALID_INPUT', 'The request was not valid.', { cause: result.error });
  }
  return result.data;
}

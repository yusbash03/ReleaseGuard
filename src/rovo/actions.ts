import { z } from 'zod';
import { createReleaseAssistantService } from '../application/container';
import type { AgentReleaseList, AgentReleaseRisk } from '../application/releaseAssistantService';
import { logger } from '../infrastructure/logging/logger';
import { getCloudIdFromContext, type ForgeContextLike } from '../resolvers/context';
import { AppError } from '../shared/errors';

/**
 * Handlers for the Rovo `action` modules in manifest.yml.
 *
 * How Rovo calls these (from the Forge `action` module docs):
 *   - The function receives `(payload, context)`. `context` is the standard
 *     Forge function context (trusted; e.g. `installContext`, the site ARI).
 *   - `payload` It holds the action's declared inputs,
 *     which the LLM extracts from the chat, plus, in some places (e.g. an
 *     open Jira issue), a `context` object with ids such as `projectKey`.
 *   - Whatever the function returns (a string or JSON) is given to the agent,
 *     which turns it into a natural-language answer.
 *
 * Security:
 *   - Inputs come from an LLM and may be wrong or invented, so they are
 *     validated and never used for authorization.
 *   - Every Jira call is made with `asUser()` (see the composition root), so
 *     the agent can only see what the person chatting can see in Jira.
 *   - These actions only read. They never change Jira or stored data.
 */

/** Optional free-text inputs. Length caps keep junk out of URLs and logs. */
const optionalText = (max: number) =>
  z
    .string()
    .max(max)
    .optional()
    .transform((value) => value?.trim() || undefined);

/** The subset of the Rovo-supplied context we read. Everything is optional. */
const rovoContextSchema = z
  .object({
    jira: z
      .object({
        projectKey: z.union([z.string(), z.number()]).optional(),
        projectId: z.union([z.string(), z.number()]).optional(),
      })
      .optional(),
  })
  .optional();

/**
 * Not `.strict()`: Rovo adds fields of its own (e.g. `context.cloudId`), and
 * unknown fields are simply ignored.
 */
const listReleasesInputSchema = z.object({
  projectKey: optionalText(40),
  context: rovoContextSchema.catch(undefined),
});

const releaseRiskInputSchema = listReleasesInputSchema.extend({
  releaseName: optionalText(255),
});

type RovoContext = z.infer<typeof rovoContextSchema>;

/**
 * The project the user asked about: the key they named in chat, otherwise
 * the project of the Jira page they are on (from the platform context).
 */
function resolveProjectRef(projectKey: string | undefined, context: RovoContext): string {
  const fromContext = context?.jira?.projectKey ?? context?.jira?.projectId;
  const ref = projectKey ?? (fromContext === undefined ? undefined : String(fromContext));
  if (!ref) {
    throw new AppError('INVALID_INPUT', 'No Jira project was given. Ask the user for the project key (for example "RD").');
  }
  return ref;
}

/** Envelope returned to Rovo: the result, or a safe explanation of what went wrong. */
export type AgentResponse<T> = { ok: true; result: T } | { ok: false; error: string };

/**
 * Runs an action and converts failures into a message the agent can relay.
 * AppError messages are written for users; anything else is a bug, which is
 * logged and replaced with a generic message so no internals leak.
 */
async function respond<T>(action: string, fn: () => Promise<T>): Promise<AgentResponse<T>> {
  const startedAt = Date.now();
  try {
    return { ok: true, result: await fn() };
  } catch (error) {
    const durationMs = Date.now() - startedAt;
    if (error instanceof AppError) {
      logger.warn('agent.action.failed', { action, code: error.code, durationMs });
      return { ok: false, error: `${error.message} (${error.code})` };
    }
    logger.error('agent.action.crashed', { action, errorName: error instanceof Error ? error.name : typeof error, durationMs });
    return { ok: false, error: 'ReleaseGuard hit an unexpected error. Please try again.' };
  }
}

function parseInput<T>(schema: z.ZodType<T>, payload: unknown): T {
  const result = schema.safeParse(payload ?? {});
  if (!result.success) {
    throw new AppError('INVALID_INPUT', 'The project key or release name was not valid.', { cause: result.error });
  }
  return result.data;
}

/** Action `releaseguard-list-releases`: the releases of a Jira project. */
export function listReleasesAction(payload: unknown, context?: ForgeContextLike): Promise<AgentResponse<AgentReleaseList>> {
  return respond('list-releases', () => {
    const input = parseInput(listReleasesInputSchema, payload);
    return createReleaseAssistantService(getCloudIdFromContext(context)).listReleases(resolveProjectRef(input.projectKey, input.context));
  });
}

/** Action `releaseguard-get-release-risk`: deterministic risk analysis of one release. */
export function getReleaseRiskAction(payload: unknown, context?: ForgeContextLike): Promise<AgentResponse<AgentReleaseRisk>> {
  return respond('get-release-risk', () => {
    const input = parseInput(releaseRiskInputSchema, payload);
    return createReleaseAssistantService(getCloudIdFromContext(context)).getReleaseRisk(
      resolveProjectRef(input.projectKey, input.context),
      input.releaseName
    );
  });
}

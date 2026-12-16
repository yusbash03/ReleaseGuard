import { z } from 'zod';
import type { ActionExecution, RemediationActionType } from '../../shared/contracts';
import { AppError } from '../../shared/errors';
import { logger } from '../logging/logger';
import type { KeyValueStore } from './keyValueStore';

/**
 * Storage for remediation actions:
 *   - a per-action "claim" that prevents the same action running twice
 *     (double clicks, two users, retries), and
 *   - a per-release execution history.
 *
 * Claim key:   action-claim:{projectId}:{releaseId}:{findingId}:{actionType}
 * History key: action-history:{projectId}:{releaseId}   (newest first, capped)
 *
 * PRIVACY: execution records store the requesting user's Atlassian account
 * id and the key of the Jira issue that was changed or created, but no
 * issue content. See docs/security.md.
 */

export const MAX_ACTION_HISTORY = 50;

/** A claim older than this with no result is treated as abandoned (e.g. the function timed out). */
export const STALE_CLAIM_MS = 2 * 60 * 1000;

export type ClaimState = { state: 'in_progress'; claimedAt: string } | { state: 'done'; execution: ActionExecution };

const executionSchema: z.ZodType<ActionExecution> = z.object({
  id: z.string(),
  releaseId: z.string(),
  findingId: z.string(),
  actionType: z.enum(['add_comment', 'create_remediation_issue']),
  requestedBy: z.string(),
  executedAt: z.string(),
  status: z.enum(['succeeded', 'partially_succeeded', 'failed']),
  result: z.object({ issueKey: z.string(), path: z.string(), detail: z.string() }).nullable(),
  errorMessage: z.string().nullable(),
});

const claimSchema: z.ZodType<ClaimState> = z.union([
  z.object({ state: z.literal('in_progress'), claimedAt: z.string() }),
  z.object({ state: z.literal('done'), execution: executionSchema }),
]);

export interface ActionKey {
  projectId: string;
  releaseId: string;
  findingId: string;
  actionType: RemediationActionType;
}

export class ActionRepository {
  constructor(
    private readonly store: KeyValueStore,
    private readonly now: () => Date
  ) {}

  private claimKey(key: ActionKey): string {
    return `action-claim:${key.projectId}:${key.releaseId}:${key.findingId}:${key.actionType}`;
  }

  private historyKey(projectId: string, releaseId: string): string {
    return `action-history:${projectId}:${releaseId}`;
  }

  /**
   * Tries to claim the right to execute an action.
   * Returns `{ claimed: true }`, or `{ claimed: false, existing }` describing
   * why not (already done, or currently running).
   */
  async claim(key: ActionKey): Promise<{ claimed: true } | { claimed: false; existing: ClaimState }> {
    const fresh: ClaimState = { state: 'in_progress', claimedAt: this.now().toISOString() };
    const storageKey = this.claimKey(key);
    try {
      if (await this.store.setIfAbsent(storageKey, fresh)) {
        return { claimed: true };
      }
      const parsed = claimSchema.safeParse(await this.store.get<unknown>(storageKey));
      if (!parsed.success) {
        // Unreadable claim: replace it rather than block the action forever.
        await this.store.set(storageKey, fresh);
        return { claimed: true };
      }
      const existing = parsed.data;
      if (existing.state === 'in_progress' && this.now().getTime() - Date.parse(existing.claimedAt) > STALE_CLAIM_MS) {
        logger.warn('action.claim.stale_takeover', { actionType: key.actionType });
        await this.store.set(storageKey, fresh);
        return { claimed: true };
      }
      return { claimed: false, existing };
    } catch (cause) {
      if (cause instanceof AppError) throw cause;
      throw new AppError('STORAGE_ERROR', 'Could not reserve the action. Please try again.', { cause });
    }
  }

  /** Marks a claimed action as done (succeeded or partially succeeded), so it cannot run again. */
  async complete(key: ActionKey, execution: ActionExecution): Promise<void> {
    await this.store.set<ClaimState>(this.claimKey(key), { state: 'done', execution });
  }

  /** Releases a claim after a failure, so the user can retry. */
  async release(key: ActionKey): Promise<void> {
    await this.store.delete(this.claimKey(key));
  }

  async listHistory(projectId: string, releaseId: string): Promise<ActionExecution[]> {
    let raw: unknown;
    try {
      raw = await this.store.get<unknown>(this.historyKey(projectId, releaseId));
    } catch (cause) {
      throw new AppError('STORAGE_ERROR', 'Could not load action history.', { cause });
    }
    if (raw === undefined) return [];
    const parsed = z.array(executionSchema).safeParse(raw);
    if (!parsed.success) {
      logger.warn('storage.action_history.invalid_shape', { releaseId });
      return [];
    }
    return parsed.data;
  }

  async appendHistory(projectId: string, execution: ActionExecution): Promise<void> {
    const existing = await this.listHistory(projectId, execution.releaseId);
    await this.store.set(this.historyKey(projectId, execution.releaseId), [execution, ...existing].slice(0, MAX_ACTION_HISTORY));
  }
}

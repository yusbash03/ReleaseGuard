import { z } from 'zod';
import type { AnalysisHistoryEntry } from '../../shared/contracts';
import { AppError } from '../../shared/errors';
import { logger } from '../logging/logger';

/**
 * Stores a short history of analysis results per release.
 *
 * TENANT ISOLATION: Forge Key-Value Storage is scoped to a single app
 * installation (one Atlassian site), so one customer's data can never be
 * read by another. Keys only need to be unique within the site.
 *
 * PRIVACY: entries hold scores, counts and timestamps only, never issue
 * summaries or other Jira content (see AnalysisHistoryEntry).
 */

export interface AnalysisHistoryRepository {
  /** Newest first. */
  list(projectId: string, releaseId: string): Promise<AnalysisHistoryEntry[]>;
  append(projectId: string, entry: AnalysisHistoryEntry): Promise<void>;
}

/** Minimal key-value store interface, satisfied by `kvs` from @forge/kvs. */
export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
}

/** How many past analyses to keep per release. */
export const MAX_HISTORY_ENTRIES = 20;

const countsSchema = z.object({
  evaluatedIssues: z.number(),
  unresolvedIssues: z.number(),
  criticalFindings: z.number(),
  highFindings: z.number(),
  otherFindings: z.number(),
});

const entrySchema = z.object({
  releaseId: z.string(),
  analysisVersion: z.string(),
  riskScore: z.number(),
  riskClassification: z.enum(['low', 'moderate', 'high', 'critical']),
  readinessStatus: z.enum(['ready', 'at_risk', 'not_ready']),
  counts: countsSchema,
  evaluatedAt: z.string(),
});

export class KvsAnalysisHistoryRepository implements AnalysisHistoryRepository {
  constructor(private readonly store: KeyValueStore) {}

  private key(projectId: string, releaseId: string): string {
    return `analysis-history:${projectId}:${releaseId}`;
  }

  async list(projectId: string, releaseId: string): Promise<AnalysisHistoryEntry[]> {
    let raw: unknown;
    try {
      raw = await this.store.get<unknown>(this.key(projectId, releaseId));
    } catch (cause) {
      throw new AppError('STORAGE_ERROR', 'Could not load analysis history.', { cause });
    }
    if (raw === undefined) {
      return [];
    }
    const parsed = z.array(entrySchema).safeParse(raw);
    if (!parsed.success) {
      // Corrupt or old-format data: don't crash, start a fresh history.
      logger.warn('storage.history.invalid_shape', { releaseId });
      return [];
    }
    return parsed.data;
  }

  async append(projectId: string, entry: AnalysisHistoryEntry): Promise<void> {
    const existing = await this.list(projectId, entry.releaseId);
    const updated = [entry, ...existing].slice(0, MAX_HISTORY_ENTRIES);
    try {
      await this.store.set(this.key(projectId, entry.releaseId), updated);
    } catch (cause) {
      throw new AppError('STORAGE_ERROR', 'Could not save analysis history.', { cause });
    }
  }
}

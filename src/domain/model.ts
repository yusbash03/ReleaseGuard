import type { IssueSummary, ProjectSummary, ReleaseSummary } from '../shared/contracts';

/**
 * Domain models used by the risk engine.
 *
 * These are plain data objects, already normalised from Jira's REST format by
 * the infrastructure layer (`src/infrastructure/jira/jiraMappers.ts`). The
 * domain layer never sees raw Jira JSON and never calls any API.
 */

/** One "is blocked by" relationship read from a Jira issue link. */
export interface BlockingLink {
  /** Jira link type name, e.g. "Blocks". */
  linkType: string;
  /** The issue that blocks the owning issue. */
  blocker: IssueSummary;
}

/** A release issue plus the relationships the risk engine needs. */
export interface ReleaseIssue extends IssueSummary {
  /** Issues that block this one, according to Jira issue links. */
  blockedBy: BlockingLink[];
  /** Jira labels (used to recognise ReleaseGuard remediation issues). */
  labels: string[];
}

/** Everything the risk engine needs to analyse one release. */
export interface ReleaseSnapshot {
  project: ProjectSummary;
  release: ReleaseSummary;
  issues: ReleaseIssue[];
  /** True when Jira had more issues than were fetched. */
  truncated: boolean;
}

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

/** Pull request states, as defined by Teamwork Graph's ExternalPullRequestStatus. */
export type PullRequestStatus = 'OPEN' | 'DRAFT' | 'MERGED' | 'DECLINED' | 'UNKNOWN';

/** A pull request linked to a Jira issue (from Teamwork Graph). */
export interface LinkedPullRequest {
  /** Teamwork Graph id (globally unique). */
  id: string;
  /** Display id from the source tool, e.g. "12" for PR #12, if known. */
  displayId: string | null;
  title: string;
  status: PullRequestStatus;
  /** Absolute https URL in the source tool, if known. */
  url: string | null;
}

/**
 * Pull requests linked to release issues, or why they could not be read.
 * `available` means the query succeeded; an issue with no entry has no
 * linked pull requests that the user can see.
 */
export type DevelopmentInfo =
  | {
      status: 'available';
      /** Keyed by Jira issue id. */
      pullRequestsByIssueId: Record<string, LinkedPullRequest[]>;
      /** Number of issues whose pull requests were requested. */
      checkedIssueCount: number;
      /** True when there were more Done issues than ReleaseGuard checks. */
      truncated: boolean;
    }
  | { status: 'unavailable'; reason: string };

/** Everything the risk engine needs to analyse one release. */
export interface ReleaseSnapshot {
  project: ProjectSummary;
  release: ReleaseSummary;
  issues: ReleaseIssue[];
  /** True when Jira had more issues than were fetched. */
  truncated: boolean;
  /** Linked pull requests from Teamwork Graph (optional data source). */
  development: DevelopmentInfo;
}

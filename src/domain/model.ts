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
 * Pull request data for release issues, from one of two sources, or why it
 * could not be read.
 *
 *  - `teamwork_graph`: Atlassian Teamwork Graph, with each pull request's
 *    title, status and link. Preferred.
 *  - `jira_development`: fallback when Teamwork Graph fails. Jira's own
 *    development information (JQL `development[pullrequests].open > 0`) says
 *    which issues have at least one open pull request, without details.
 *
 * In both, an issue with no entry has no (open) pull requests the user can see.
 */
export type DevelopmentInfo =
  | {
      status: 'available';
      source: 'teamwork_graph';
      /** Keyed by Jira issue id. */
      pullRequestsByIssueId: Record<string, LinkedPullRequest[]>;
      /** Number of issues whose pull requests were requested. */
      checkedIssueCount: number;
      /** True when there were more Done issues than ReleaseGuard checks. */
      truncated: boolean;
    }
  | {
      status: 'available';
      source: 'jira_development';
      /** Ids of checked issues that have at least one open pull request. */
      issueIdsWithOpenPullRequests: string[];
      checkedIssueCount: number;
      truncated: boolean;
      /** Why Teamwork Graph was not used. */
      teamworkGraphReason: string;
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

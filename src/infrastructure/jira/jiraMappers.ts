import type { IssueSummary, ProjectSummary, ReleaseSummary, StatusCategory } from '../../shared/contracts';
import type { BlockingLink, ReleaseIssue } from '../../domain/model';
import { BLOCKING_LINK_TYPE_NAMES } from '../../domain/riskRules';
import type { JiraIssue, JiraLinkedIssue, JiraVersion } from './jiraSchemas';

/**
 * Converts validated Jira REST responses into ReleaseGuard's domain models.
 * Keeping this translation in one place means the domain layer never depends
 * on Jira's JSON format.
 */

export function toProjectSummary(project: { id: string; key: string; name: string }): ProjectSummary {
  return { id: project.id, key: project.key, name: project.name };
}

export function toReleaseSummary(version: JiraVersion): ReleaseSummary {
  return {
    id: version.id,
    projectId: version.projectId,
    name: version.name,
    description: version.description?.trim() ? version.description : null,
    startDate: version.startDate ?? null,
    releaseDate: version.releaseDate ?? null,
    status: version.archived ? 'archived' : version.released ? 'released' : 'unreleased',
    overdue: version.overdue ?? false,
  };
}

export function toStatusCategory(key: string | undefined): StatusCategory {
  return key === 'new' || key === 'indeterminate' || key === 'done' ? key : 'unknown';
}

export function issuePath(key: string): string {
  return `/browse/${encodeURIComponent(key)}`;
}

/** Maps an issue that Jira embedded inside an issue link. */
function toLinkedIssueSummary(linked: JiraLinkedIssue): IssueSummary {
  const fields = linked.fields;
  return {
    id: linked.id,
    key: linked.key,
    summary: fields?.summary ?? linked.key,
    issueType: fields?.issuetype?.name ?? 'Unknown',
    status: fields?.status?.name ?? 'Unknown',
    statusCategory: toStatusCategory(fields?.status?.statusCategory?.key),
    priority: fields?.priority?.name ?? null,
    // Jira does not include due date or assignee for linked issues.
    dueDate: null,
    assignee: null,
    path: issuePath(linked.key),
  };
}

/**
 * Maps a search result issue, extracting "is blocked by" relationships.
 *
 * Jira link direction: when B blocks A, A's `issuelinks` contains an entry of
 * type "Blocks" whose `inwardIssue` is B ("A is blocked by B"). Entries with
 * `outwardIssue` mean the opposite ("A blocks X") and are not blockers of A.
 */
export function toReleaseIssue(issue: JiraIssue): ReleaseIssue {
  const fields = issue.fields;

  const blockedBy: BlockingLink[] = [];
  for (const link of fields.issuelinks ?? []) {
    const isBlockingType = BLOCKING_LINK_TYPE_NAMES.includes(link.type.name.trim().toLowerCase());
    if (isBlockingType && link.inwardIssue) {
      blockedBy.push({ linkType: link.type.name, blocker: toLinkedIssueSummary(link.inwardIssue) });
    }
  }

  return {
    id: issue.id,
    key: issue.key,
    summary: fields.summary,
    issueType: fields.issuetype?.name ?? 'Unknown',
    status: fields.status.name,
    statusCategory: toStatusCategory(fields.status.statusCategory?.key),
    priority: fields.priority?.name ?? null,
    dueDate: fields.duedate ?? null,
    assignee: fields.assignee ? { accountId: fields.assignee.accountId, displayName: fields.assignee.displayName } : null,
    path: issuePath(issue.key),
    blockedBy,
    labels: fields.labels ?? [],
  };
}

/**
 * When a blocker is itself part of the release, replace the partial linked
 * copy with the full issue (which has assignee and due date).
 */
export function enrichBlockers(issues: ReleaseIssue[]): ReleaseIssue[] {
  const byKey = new Map(issues.map((issue) => [issue.key, issue]));
  return issues.map((issue) => ({
    ...issue,
    blockedBy: issue.blockedBy.map((link) => {
      const full = byKey.get(link.blocker.key);
      if (!full) {
        return link;
      }
      const { blockedBy: _ignored, labels: _labels, ...summary } = full;
      return { ...link, blocker: summary };
    }),
  }));
}

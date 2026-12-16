import type { IssueSummary, ProjectSummary, ReleaseSummary } from '../../src/shared/contracts';
import type { DevelopmentInfo, ReleaseIssue, ReleaseSnapshot } from '../../src/domain/model';

/**
 * Test data builders. They produce realistic, fully-typed objects with
 * sensible defaults so each test only spells out what it is testing.
 * (Test fixtures only: never used by production code.)
 */

export const PROJECT: ProjectSummary = { id: '10000', key: 'RG', name: 'ReleaseGuard Demo' };

export const RELEASE: ReleaseSummary = {
  id: '10100',
  projectId: '10000',
  name: 'v1.0',
  description: null,
  startDate: '2026-12-01',
  releaseDate: '2026-12-20',
  status: 'unreleased',
  overdue: false,
};

let counter = 0;

export function issueSummary(overrides: Partial<IssueSummary> = {}): IssueSummary {
  counter += 1;
  const key = overrides.key ?? `RG-${counter}`;
  return {
    id: String(20000 + counter),
    key,
    summary: `Issue ${key}`,
    issueType: 'Task',
    status: 'In Progress',
    statusCategory: 'indeterminate',
    priority: 'Medium',
    dueDate: null,
    assignee: { accountId: 'acc-1', displayName: 'Dana Developer' },
    path: `/browse/${key}`,
    ...overrides,
  };
}

export function releaseIssue(overrides: Partial<ReleaseIssue> = {}): ReleaseIssue {
  const { blockedBy = [], labels = [], ...rest } = overrides;
  return { ...issueSummary(rest), blockedBy, labels };
}

export function done(overrides: Partial<ReleaseIssue> = {}): ReleaseIssue {
  return releaseIssue({ status: 'Done', statusCategory: 'done', ...overrides });
}

/** Without Teamwork Graph by default, like a site with no development tool connected. */
export const NO_DEVELOPMENT: DevelopmentInfo = { status: 'unavailable', reason: 'Not configured in this test.' };

export function snapshot(issues: ReleaseIssue[], truncated = false, development: DevelopmentInfo = NO_DEVELOPMENT): ReleaseSnapshot {
  return { project: PROJECT, release: RELEASE, issues, truncated, development };
}

/** A fixed "now" so date-based rules are deterministic: 2026-12-16 12:00 UTC. */
export const NOW = new Date('2026-12-16T12:00:00.000Z');

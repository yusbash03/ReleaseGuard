import { describe, expect, it } from 'vitest';
import { analyzeRelease, classifyPriority, classifyScore } from '../../src/domain/riskEngine';
import { RISK_RULES } from '../../src/domain/riskRules';
import type { DevelopmentInfo, LinkedPullRequest } from '../../src/domain/model';
import { NOW, done, issueSummary, releaseIssue, snapshot } from '../fixtures/builders';

describe('risk engine: scoring bands', () => {
  it('scores an empty release as 0 / low, but not "ready" because nothing was evaluated', () => {
    const result = analyzeRelease(snapshot([]), NOW);
    expect(result.riskScore).toBe(0);
    expect(result.riskClassification).toBe('low');
    expect(result.readinessStatus).toBe('at_risk');
    expect(result.findings).toEqual([]);
  });

  it('scores a release whose issues are all medium priority and on time as zero risk and ready', () => {
    const result = analyzeRelease(snapshot([releaseIssue(), releaseIssue({ priority: 'Low' })]), NOW);
    expect(result.riskScore).toBe(0);
    expect(result.riskClassification).toBe('low');
    expect(result.readinessStatus).toBe('ready');
    expect(result.counts).toMatchObject({ evaluatedIssues: 2, unresolvedIssues: 2 });
  });

  it('classifies one overdue task (15) as low risk', () => {
    const result = analyzeRelease(snapshot([releaseIssue({ dueDate: '2026-12-10' })]), NOW);
    expect(result.riskScore).toBe(15);
    expect(result.riskClassification).toBe('low');
    expect(result.findings.map((f) => f.category)).toEqual(['overdue_task']);
  });

  it('classifies one critical issue (25) as moderate and at risk', () => {
    const result = analyzeRelease(snapshot([releaseIssue({ priority: 'Highest' })]), NOW);
    expect(result.riskScore).toBe(25);
    expect(result.riskClassification).toBe('moderate');
    expect(result.readinessStatus).toBe('at_risk');
  });

  it('classifies a critical issue plus a blocked dependency (45 + overdue 15 = 60) as high and not ready', () => {
    const blocker = issueSummary({ key: 'RG-90', statusCategory: 'new', status: 'To Do' });
    const result = analyzeRelease(
      snapshot([
        releaseIssue({ key: 'RG-1', priority: 'Highest' }),
        releaseIssue({ key: 'RG-2', blockedBy: [{ linkType: 'Blocks', blocker }] }),
        releaseIssue({ key: 'RG-3', dueDate: '2026-12-01' }),
      ]),
      NOW
    );
    expect(result.riskScore).toBe(25 + 20 + 15);
    expect(result.riskClassification).toBe('high');
    expect(result.readinessStatus).toBe('not_ready');
  });

  it('classifies 75+ as critical and caps the score at 100 while keeping the uncapped total', () => {
    const issues = [1, 2, 3, 4, 5].map((n) => releaseIssue({ key: `RG-${n}`, priority: 'Highest' }));
    const result = analyzeRelease(snapshot(issues), NOW);
    expect(result.uncappedScore).toBe(5 * 25);
    expect(result.riskScore).toBe(100);
    expect(result.riskClassification).toBe('critical');
  });

  it('maps band boundaries exactly', () => {
    expect([0, 24, 25, 49, 50, 74, 75, 100].map(classifyScore)).toEqual([
      'low', 'low', 'moderate', 'moderate', 'high', 'high', 'critical', 'critical',
    ]);
  });
});

describe('risk engine: findings and evidence', () => {
  it('counts different problems on the same issue separately (critical AND overdue)', () => {
    const result = analyzeRelease(snapshot([releaseIssue({ key: 'RG-7', priority: 'Highest', dueDate: '2026-12-01' })]), NOW);
    expect(result.findings.map((f) => f.id).sort()).toEqual(['critical_unresolved_issue:RG-7', 'overdue_task:RG-7']);
    expect(result.riskScore).toBe(40);
  });

  it('links every finding to the Jira issue it is about', () => {
    const result = analyzeRelease(snapshot([releaseIssue({ key: 'RG-8', priority: 'High' })]), NOW);
    const [finding] = result.findings;
    expect(finding?.source).toEqual({ provider: 'jira', externalId: 'RG-8', title: 'RG-8: Issue RG-8', path: '/browse/RG-8' });
    expect(finding?.riskPoints).toBe(RISK_RULES.high_priority_unresolved_issue.points);
    expect(finding?.recommendation).toContain('RG-8');
  });

  it('recommends assigning an owner when a critical issue is unassigned', () => {
    const result = analyzeRelease(snapshot([releaseIssue({ key: 'RG-9', priority: 'Blocker', assignee: null })]), NOW);
    expect(result.findings[0]?.recommendation).toMatch(/Assign an owner to RG-9/);
    expect(result.findings[0]?.owner).toBeNull();
  });

  it('orders findings by points, highest first', () => {
    const result = analyzeRelease(
      snapshot([releaseIssue({ key: 'RG-1', dueDate: '2026-12-01' }), releaseIssue({ key: 'RG-2', priority: 'Highest' })]),
      NOW
    );
    expect(result.findings.map((f) => f.riskPoints)).toEqual([25, 15]);
  });
});

describe('risk engine: no double counting', () => {
  it('gives an issue only one priority finding', () => {
    // "Highest" is critical; it must not also score as high priority.
    const result = analyzeRelease(snapshot([releaseIssue({ key: 'RG-1', priority: 'Highest' })]), NOW);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.category).toBe('critical_unresolved_issue');
  });

  it('gives an issue with several open blockers one blocked-dependency finding listing all of them', () => {
    const blockers = ['RG-50', 'RG-51', 'RG-52'].map((key) => ({ linkType: 'Blocks', blocker: issueSummary({ key, statusCategory: 'new' as const }) }));
    const result = analyzeRelease(snapshot([releaseIssue({ key: 'RG-1', blockedBy: blockers })]), NOW);
    expect(result.findings).toHaveLength(1);
    expect(result.riskScore).toBe(20);
    expect(result.findings[0]?.relatedEvidence.map((e) => e.externalId)).toEqual(['RG-50', 'RG-51', 'RG-52']);
  });

  it('does not score a ReleaseGuard remediation issue as a separate risk', () => {
    // RG-7 was created by ReleaseGuard to fix RG-1; Jira gave it the project's
    // default priority (Critical on some sites). Only RG-1 should score.
    const result = analyzeRelease(
      snapshot([
        releaseIssue({ key: 'RG-1', priority: 'Highest' }),
        releaseIssue({ key: 'RG-7', priority: 'Critical', labels: ['releaseguard'], dueDate: '2026-12-01' }),
      ]),
      NOW
    );
    expect(result.riskScore).toBe(25);
    expect(result.findings.map((f) => f.id)).toEqual(['critical_unresolved_issue:RG-1']);
    expect(result.remediationIssueKeys).toEqual(['RG-7']);
    expect(result.counts).toMatchObject({ evaluatedIssues: 2, unresolvedIssues: 2 });
  });

  it('still scores issues that merely have other labels', () => {
    const result = analyzeRelease(snapshot([releaseIssue({ key: 'RG-1', priority: 'Highest', labels: ['backend', 'releaseguard-demo'] })]), NOW);
    expect(result.riskScore).toBe(25);
    expect(result.remediationIssueKeys).toEqual([]);
  });

  it('counts an issue returned twice by Jira only once', () => {
    const issue = releaseIssue({ key: 'RG-1', priority: 'Highest' });
    const result = analyzeRelease(snapshot([issue, { ...issue }]), NOW);
    expect(result.riskScore).toBe(25);
    expect(result.counts.evaluatedIssues).toBe(1);
  });
});

describe('risk engine: resolved work and missing evidence', () => {
  it('ignores resolved issues entirely, even if critical and past due', () => {
    const result = analyzeRelease(snapshot([done({ priority: 'Highest', dueDate: '2026-01-01' })]), NOW);
    expect(result.riskScore).toBe(0);
    expect(result.counts.unresolvedIssues).toBe(0);
  });

  it('does not treat an issue with an unknown status category as unresolved', () => {
    const result = analyzeRelease(snapshot([releaseIssue({ priority: 'Highest', statusCategory: 'unknown' })]), NOW);
    expect(result.findings).toEqual([]);
  });

  it('does not mark an issue overdue without a due date, or when it is due today', () => {
    const result = analyzeRelease(snapshot([releaseIssue({ dueDate: null }), releaseIssue({ dueDate: '2026-12-16' })]), NOW);
    expect(result.findings).toEqual([]);
  });

  it('does not raise a blocked-dependency finding when the blocker is done', () => {
    const blocker = issueSummary({ key: 'RG-60', statusCategory: 'done', status: 'Done' });
    const result = analyzeRelease(snapshot([releaseIssue({ blockedBy: [{ linkType: 'Blocks', blocker }] })]), NOW);
    expect(result.findings).toEqual([]);
    expect(result.dependencies.edges).toHaveLength(1);
    expect(result.dependencies.unresolvedCount).toBe(0);
  });

  it('does not raise a blocked-dependency finding when the blocker status is unknown', () => {
    const blocker = issueSummary({ key: 'RG-61', statusCategory: 'unknown' });
    const result = analyzeRelease(snapshot([releaseIssue({ blockedBy: [{ linkType: 'Blocks', blocker }] })]), NOW);
    expect(result.findings).toEqual([]);
  });

  it('reports approval, requirement and documentation checks as not evaluated instead of guessing', () => {
    const result = analyzeRelease(snapshot([releaseIssue()]), NOW);
    const notEvaluated = result.checks.filter((c) => c.status === 'not_evaluated').map((c) => c.category);
    // The pull request check is also not evaluated here: this snapshot has no Teamwork Graph data.
    expect(notEvaluated).toEqual(['unmerged_pull_request', 'missing_required_approval', 'missing_release_requirement', 'documentation_inconsistency']);
    expect(result.findings.some((f) => notEvaluated.includes(f.category))).toBe(false);
  });

  it('marks a truncated analysis as at risk even with a low score', () => {
    const result = analyzeRelease(snapshot([releaseIssue()], true), NOW);
    expect(result.riskScore).toBe(0);
    expect(result.readinessStatus).toBe('at_risk');
  });
});

describe('classifyPriority', () => {
  it('matches Jira priority names case-insensitively and ignores others', () => {
    expect(classifyPriority('HIGHEST')).toBe('critical');
    expect(classifyPriority(' Critical ')).toBe('critical');
    expect(classifyPriority('high')).toBe('high');
    expect(classifyPriority('Medium')).toBeNull();
    expect(classifyPriority(null)).toBeNull();
  });
});

describe('risk engine: unmerged pull requests (Teamwork Graph)', () => {
  const pr = (overrides: Partial<LinkedPullRequest> = {}): LinkedPullRequest => ({
    id: 'pr-1',
    displayId: '12',
    title: 'Add checkout retry',
    status: 'OPEN',
    url: 'https://github.com/example/repo/pull/12',
    ...overrides,
  });
  const dev = (pullRequestsByIssueId: Record<string, LinkedPullRequest[]>, checkedIssueCount = 1, truncated = false): DevelopmentInfo => ({
    status: 'available',
    source: 'teamwork_graph',
    pullRequestsByIssueId,
    checkedIssueCount,
    truncated,
  });

  it('flags a Done issue whose linked pull request is still open, with the PR as evidence', () => {
    const issue = done({ id: '501', key: 'RG-5' });
    const result = analyzeRelease(snapshot([issue], false, dev({ '501': [pr()] })), NOW);

    expect(result.riskScore).toBe(RISK_RULES.unmerged_pull_request.points);
    const [finding] = result.findings;
    expect(finding).toMatchObject({ id: 'unmerged_pull_request:RG-5', severity: 'high' });
    expect(finding?.relatedEvidence).toEqual([
      { provider: 'development', externalId: 'pr-1', title: '#12 Add checkout retry (open)', path: 'https://github.com/example/repo/pull/12' },
    ]);
    expect(finding?.recommendation).toContain('Merge #12');
    expect(result.development).toMatchObject({ status: 'available', checkedIssues: 1, linkedPullRequests: 1 });
    expect(result.checks.find((c) => c.category === 'unmerged_pull_request')?.status).toBe('evaluated');
  });

  it('treats drafts as unmerged, and merged or declined pull requests as fine', () => {
    const issues = [done({ id: '1', key: 'RG-1' }), done({ id: '2', key: 'RG-2' }), done({ id: '3', key: 'RG-3' })];
    const result = analyzeRelease(
      snapshot(issues, false, dev({ '1': [pr({ status: 'DRAFT' })], '2': [pr({ status: 'MERGED' })], '3': [pr({ status: 'DECLINED' })] }, 3)),
      NOW
    );
    expect(result.findings.map((f) => f.id)).toEqual(['unmerged_pull_request:RG-1']);
  });

  it('raises one finding per issue however many pull requests are open', () => {
    const result = analyzeRelease(
      snapshot([done({ id: '1', key: 'RG-1' })], false, dev({ '1': [pr({ id: 'a', displayId: '1' }), pr({ id: 'b', displayId: '2' })] })),
      NOW
    );
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.relatedEvidence).toHaveLength(2);
    expect(result.riskScore).toBe(15);
  });

  it('ignores open pull requests on unresolved issues (work in progress is expected)', () => {
    const result = analyzeRelease(snapshot([releaseIssue({ id: '1', key: 'RG-1' })], false, dev({ '1': [pr()] })), NOW);
    expect(result.findings).toEqual([]);
  });

  it('uses the title when the pull request has no display id, and keeps a missing URL empty', () => {
    const result = analyzeRelease(snapshot([done({ id: '1', key: 'RG-1' })], false, dev({ '1': [pr({ displayId: null, url: null })] })), NOW);
    expect(result.findings[0]?.relatedEvidence[0]).toMatchObject({ title: 'Add checkout retry (open)', path: '' });
    expect(result.findings[0]?.recommendation).toContain('Merge "Add checkout retry"');
  });

  it('reports the check as not evaluated, with the reason, when Teamwork Graph is unavailable', () => {
    const result = analyzeRelease(snapshot([done({ id: '1', key: 'RG-1' })], false, { status: 'unavailable', reason: 'Teamwork Graph could not be reached.' }), NOW);
    const check = result.checks.find((c) => c.category === 'unmerged_pull_request');
    expect(check).toMatchObject({ status: 'not_evaluated', detail: 'Pull requests were not checked: Teamwork Graph could not be reached.' });
    expect(result.development).toMatchObject({ status: 'unavailable', linkedPullRequests: 0 });
  });

  it('warns that "no pull requests" may mean missing access, and notes truncation', () => {
    const none = analyzeRelease(snapshot([done({ id: '1', key: 'RG-1' })], false, dev({}, 1)), NOW);
    expect(none.development.detail).toContain('check that an admin has approved');
    const truncated = analyzeRelease(snapshot([done({ id: '1', key: 'RG-1' })], false, dev({ '1': [pr({ status: 'MERGED' })] }, 100, true)), NOW);
    expect(truncated.development.detail).toContain('first 100');
    expect(truncated.checks.find((c) => c.category === 'unmerged_pull_request')?.detail).toContain('Only some Done issues');
  });

  describe('Jira development information fallback', () => {
    const jiraDev = (ids: string[], checkedIssueCount = 2, truncated = false): DevelopmentInfo => ({
      status: 'available',
      source: 'jira_development',
      issueIdsWithOpenPullRequests: ids,
      checkedIssueCount,
      truncated,
      teamworkGraphReason: 'Teamwork Graph returned an error for this query.',
    });

    it('flags Done issues Jira reports as having an open pull request, saying where it came from', () => {
      const issues = [done({ id: '6', key: 'RD-6' }), done({ id: '7', key: 'RD-7' })];
      const result = analyzeRelease(snapshot(issues, false, jiraDev(['6'])), NOW);

      expect(result.findings.map((f) => f.id)).toEqual(['unmerged_pull_request:RD-6']);
      expect(result.riskScore).toBe(RISK_RULES.unmerged_pull_request.points);
      expect(result.findings[0]?.description).toContain("Jira's development information shows an open pull request");
      expect(result.findings[0]?.relatedEvidence).toEqual([]);
      expect(result.development).toMatchObject({ status: 'available', source: 'jira_development', checkedIssues: 2, linkedPullRequests: 1 });
      expect(result.development.detail).toBe(
        'Teamwork Graph was unavailable (Teamwork Graph returned an error for this query), so Jira development information was used instead. Checked 2 Done issues: 1 has an open pull request.'
      );
      expect(result.checks.find((c) => c.category === 'unmerged_pull_request')).toMatchObject({
        status: 'evaluated',
        detail: expect.stringContaining('from Jira development information'),
      });
    });

    it('ignores ids that are not Done issues in the release', () => {
      const result = analyzeRelease(snapshot([releaseIssue({ id: '6', key: 'RD-6' })], false, jiraDev(['6', '999'])), NOW);
      expect(result.findings).toEqual([]);
    });
  });
});

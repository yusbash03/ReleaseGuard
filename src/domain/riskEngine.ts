import type {
  AnalysisCounts,
  DevelopmentSummary,
  EvidenceReference,
  IssueSummary,
  ReadinessStatus,
  RiskCategory,
  RiskCheckResult,
  RiskClassification,
  RiskFinding,
} from '../shared/contracts';
import { buildDependencySummary } from './dependencyGraph';
import type { DevelopmentInfo, LinkedPullRequest, ReleaseIssue, ReleaseSnapshot } from './model';
import { REMEDIATION_LABEL } from './remediation';
import {
  ANALYSIS_VERSION,
  CLASSIFICATION_BANDS,
  CRITICAL_PRIORITY_NAMES,
  HIGH_PRIORITY_NAMES,
  MAX_RISK_SCORE,
  RISK_RULES,
  UNMERGED_PULL_REQUEST_STATUSES,
} from './riskRules';

/**
 * Deterministic release risk engine.
 *
 * Given the same release snapshot and the same `now`, it always returns the
 * same result. No AI is involved in scoring: every point comes from a rule
 * in `riskRules.ts` and every finding points at the Jira record behind it.
 *
 * Double-counting rules (so one root cause is not scored twice):
 *   - An issue gets at most ONE priority finding: critical wins over high.
 *   - An issue gets at most ONE blocked-dependency finding, however many
 *     open blockers it has; all blockers are listed as related evidence.
 *   - Findings are keyed by `${category}:${issueKey}`, so an issue returned
 *     twice by Jira is still counted once.
 *   - Remediation issues (label "releaseguard", created by ReleaseGuard to
 *     fix an existing finding) raise no findings of their own: the risk is
 *     already counted on the issue they remediate.
 * Different problems on the same issue (e.g. critical AND overdue) are
 * separate risks and are both counted.
 */

export interface EngineResult {
  analysisVersion: string;
  riskScore: number;
  uncappedScore: number;
  remediationIssueKeys: string[];
  riskClassification: RiskClassification;
  readinessStatus: ReadinessStatus;
  findings: RiskFinding[];
  checks: RiskCheckResult[];
  dependencies: ReturnType<typeof buildDependencySummary>;
  development: DevelopmentSummary;
  counts: AnalysisCounts;
}

/**
 * Analyses a release snapshot.
 *
 * @param snapshot Release data already fetched from Jira.
 * @param now      The analysis time. Passed in (not read from the clock) so
 *                 results are reproducible and testable.
 */
export function analyzeRelease(snapshot: ReleaseSnapshot, now: Date): EngineResult {
  const detectedAt = now.toISOString();
  const today = toIsoDate(now);
  const releaseId = snapshot.release.id;

  // De-duplicate issues by key first, in case Jira returned one twice.
  const issues = uniqueByKey(snapshot.issues);
  const unresolved = issues.filter(isUnresolved);
  const remediationIssues = unresolved.filter(isRemediationIssue);
  const scoredIssues = unresolved.filter((issue) => !isRemediationIssue(issue));

  const findings = new Map<string, RiskFinding>();
  const addFinding = (finding: Omit<RiskFinding, 'id' | 'releaseId' | 'riskPoints' | 'severity' | 'status' | 'detectedAt'>): void => {
    const rule = RISK_RULES[finding.category];
    const id = `${finding.category}:${finding.source.externalId}`;
    if (findings.has(id)) {
      return;
    }
    findings.set(id, {
      ...finding,
      id,
      releaseId,
      riskPoints: rule.points,
      severity: rule.severity,
      status: 'open',
      detectedAt,
    });
  };

  for (const issue of scoredIssues) {
    // --- Priority (one finding per issue: critical outranks high) ---------
    const priorityLevel = classifyPriority(issue.priority);
    if (priorityLevel === 'critical') {
      addFinding({
        category: 'critical_unresolved_issue',
        title: `Critical issue ${issue.key} is unresolved`,
        description: `${issue.key} "${issue.summary}" has priority ${issue.priority} and is still "${issue.status}".`,
        source: issueEvidence(issue),
        relatedEvidence: [],
        owner: issue.assignee,
        recommendation: issue.assignee
          ? `Resolve ${issue.key} before release, or move it out of this release if it is not required.`
          : `Assign an owner to ${issue.key}, then resolve it or move it out of this release.`,
      });
    } else if (priorityLevel === 'high') {
      addFinding({
        category: 'high_priority_unresolved_issue',
        title: `High-priority issue ${issue.key} is unresolved`,
        description: `${issue.key} "${issue.summary}" has priority ${issue.priority} and is still "${issue.status}".`,
        source: issueEvidence(issue),
        relatedEvidence: [],
        owner: issue.assignee,
        recommendation: issue.assignee
          ? `Confirm ${issue.key} will be done before the release date, or descope it.`
          : `Assign an owner to ${issue.key} and confirm whether it is required for this release.`,
      });
    }

    // --- Overdue (needs an explicit due date in the past) -----------------
    if (issue.dueDate !== null && issue.dueDate < today) {
      addFinding({
        category: 'overdue_task',
        title: `${issue.key} is past its due date`,
        description: `${issue.key} "${issue.summary}" was due on ${issue.dueDate} and is still "${issue.status}".`,
        source: issueEvidence(issue),
        relatedEvidence: [],
        owner: issue.assignee,
        recommendation: `Review ${issue.key} with ${issue.assignee?.displayName ?? 'the team'}: agree a new due date or remove it from the release.`,
      });
    }

    // --- Blocked dependency (needs an open "Blocks" link) ------------------
    const openBlockers = issue.blockedBy.filter((link) => link.blocker.statusCategory === 'new' || link.blocker.statusCategory === 'indeterminate');
    if (openBlockers.length > 0) {
      const blockerKeys = openBlockers.map((link) => link.blocker.key).join(', ');
      addFinding({
        category: 'blocked_dependency',
        title: `${issue.key} is blocked by unresolved work`,
        description: `${issue.key} "${issue.summary}" is blocked by ${blockerKeys}, which ${openBlockers.length === 1 ? 'is' : 'are'} not done.`,
        source: issueEvidence(issue),
        relatedEvidence: openBlockers.map((link) => issueEvidence(link.blocker)),
        owner: issue.assignee,
        recommendation: `Resolve or unblock ${blockerKeys} first; ${issue.key} cannot be finished until ${openBlockers.length === 1 ? 'it is' : 'they are'} done.`,
      });
    }
  }

  // --- Unmerged pull request (needs development data) ----------------------
  // A Done issue whose linked pull request is still open or a draft: Jira
  // says the work is finished, but its code has not been merged, so it may
  // not actually ship in this release. One finding per issue either way.
  const development = snapshot.development;
  if (development.status === 'available' && development.source === 'jira_development') {
    // Fallback data: only "has an open pull request", no pull request details.
    const withOpenPullRequests = new Set(development.issueIdsWithOpenPullRequests);
    for (const issue of issues.filter((i) => i.statusCategory === 'done' && withOpenPullRequests.has(i.id))) {
      addFinding({
        category: 'unmerged_pull_request',
        title: `${issue.key} is Done but has an unmerged pull request`,
        description: `${issue.key} "${issue.summary}" is "${issue.status}", but Jira's development information shows an open pull request linked to it.`,
        source: issueEvidence(issue),
        relatedEvidence: [],
        owner: issue.assignee,
        recommendation: `Merge the open pull request shown in ${issue.key}'s Development panel before the release, or reopen ${issue.key} if the work is not finished.`,
      });
    }
  }
  if (development.status === 'available' && development.source === 'teamwork_graph') {
    const { pullRequestsByIssueId } = development;
    for (const issue of issues.filter((i) => i.statusCategory === 'done')) {
      const unmerged = (pullRequestsByIssueId[issue.id] ?? []).filter((pr) => UNMERGED_PULL_REQUEST_STATUSES.includes(pr.status));
      if (unmerged.length === 0) {
        continue;
      }
      const names = unmerged.map(pullRequestName).join(', ');
      addFinding({
        category: 'unmerged_pull_request',
        title: `${issue.key} is Done but has an unmerged pull request`,
        description: `${issue.key} "${issue.summary}" is "${issue.status}", but its linked pull request${unmerged.length === 1 ? '' : 's'} ${names} ${unmerged.length === 1 ? 'is' : 'are'} not merged.`,
        source: issueEvidence(issue),
        relatedEvidence: unmerged.map(pullRequestEvidence),
        owner: issue.assignee,
        recommendation: `Merge ${names} before the release, or reopen ${issue.key} if the work is not finished.`,
      });
    }
  }

  const findingList = [...findings.values()].sort(compareFindings);
  const uncappedScore = findingList.reduce((sum, finding) => sum + finding.riskPoints, 0);
  const riskScore = Math.min(MAX_RISK_SCORE, uncappedScore);
  const riskClassification = classifyScore(riskScore);

  const counts: AnalysisCounts = {
    evaluatedIssues: issues.length,
    unresolvedIssues: unresolved.length,
    criticalFindings: findingList.filter((f) => f.severity === 'critical').length,
    highFindings: findingList.filter((f) => f.severity === 'high').length,
    otherFindings: findingList.filter((f) => f.severity !== 'critical' && f.severity !== 'high').length,
  };

  return {
    analysisVersion: ANALYSIS_VERSION,
    riskScore,
    uncappedScore,
    remediationIssueKeys: remediationIssues.map((issue) => issue.key),
    riskClassification,
    readinessStatus: deriveReadiness(riskClassification, counts, snapshot.truncated),
    findings: findingList,
    checks: buildChecks(findingList, snapshot.development),
    dependencies: buildDependencySummary(issues),
    development: summarizeDevelopment(snapshot.development),
    counts,
  };
}

/** Maps a numeric score to its classification band. */
export function classifyScore(score: number): RiskClassification {
  const band = CLASSIFICATION_BANDS.find((b) => score >= b.minScore);
  return band ? band.classification : 'low';
}

/** Returns 'critical', 'high' or null for a Jira priority name. */
export function classifyPriority(priority: string | null): 'critical' | 'high' | null {
  if (priority === null) {
    return null;
  }
  const name = priority.trim().toLowerCase();
  if (CRITICAL_PRIORITY_NAMES.includes(name)) {
    return 'critical';
  }
  if (HIGH_PRIORITY_NAMES.includes(name)) {
    return 'high';
  }
  return null;
}

/**
 * Readiness rules:
 *   - High or critical classification            -> not ready
 *   - Moderate classification                    -> at risk
 *   - Empty release, or issues were truncated    -> at risk (incomplete picture)
 *   - Otherwise                                  -> ready
 */
function deriveReadiness(classification: RiskClassification, counts: AnalysisCounts, truncated: boolean): ReadinessStatus {
  if (classification === 'critical' || classification === 'high') {
    return 'not_ready';
  }
  if (classification === 'moderate' || counts.evaluatedIssues === 0 || truncated) {
    return 'at_risk';
  }
  return 'ready';
}

/**
 * Reports, for every risk category, whether it was evaluated. The approval,
 * requirement and documentation checks need a project-level definition of
 * what is required; until one is configured they are reported as
 * not evaluated instead of being guessed.
 */
function buildChecks(findings: ReadonlyArray<RiskFinding>, development: DevelopmentInfo): RiskCheckResult[] {
  const countFor = (category: RiskCategory): number => findings.filter((f) => f.category === category).length;

  const evaluated = (category: RiskCategory, detail: string): RiskCheckResult => ({
    category,
    label: RISK_RULES[category].label,
    status: 'evaluated',
    findingCount: countFor(category),
    detail,
  });
  const notEvaluated = (category: RiskCategory, detail: string): RiskCheckResult => ({
    category,
    label: RISK_RULES[category].label,
    status: 'not_evaluated',
    findingCount: 0,
    detail,
  });

  return [
    evaluated('critical_unresolved_issue', 'Unresolved issues with priority Highest, Blocker or Critical.'),
    evaluated('high_priority_unresolved_issue', 'Unresolved issues with priority High or Major.'),
    evaluated('blocked_dependency', 'Unresolved issues with a Jira "is blocked by" link to work that is not done.'),
    evaluated('overdue_task', 'Unresolved issues whose Jira due date has passed.'),
    development.status === 'unavailable'
      ? notEvaluated('unmerged_pull_request', `Pull requests were not checked: ${development.reason}`)
      : evaluated(
          'unmerged_pull_request',
          (development.source === 'teamwork_graph'
            ? 'Done issues with a linked pull request that is open or a draft (from Atlassian Teamwork Graph).'
            : 'Done issues with an open pull request, from Jira development information (Teamwork Graph was unavailable, so pull request details are not shown).') +
            (development.truncated ? ' Only some Done issues were checked.' : '')
        ),
    notEvaluated('missing_required_approval', 'No approval requirement is defined for this project, so approvals were not checked.'),
    notEvaluated('missing_release_requirement', 'No release requirements are defined for this project, so they were not checked.'),
    notEvaluated('documentation_inconsistency', 'Documentation is not compared yet, so no inconsistency is reported.'),
  ];
}

function summarizeDevelopment(development: DevelopmentInfo): DevelopmentSummary {
  if (development.status === 'unavailable') {
    return { status: 'unavailable', source: null, detail: development.reason, checkedIssues: 0, linkedPullRequests: 0 };
  }
  const issues = development.checkedIssueCount === 1 ? 'Done issue' : 'Done issues';
  if (development.source === 'jira_development') {
    const count = development.issueIdsWithOpenPullRequests.length;
    const scope = development.truncated ? `the first ${development.checkedIssueCount}` : String(development.checkedIssueCount);
    return {
      status: 'available',
      source: 'jira_development',
      detail:
        `Teamwork Graph was unavailable (${development.teamworkGraphReason.replace(/\.$/, '')}), so Jira development information was used instead. ` +
        `Checked ${scope} ${issues}: ${count} ${count === 1 ? 'has' : 'have'} an open pull request.`,
      checkedIssues: development.checkedIssueCount,
      linkedPullRequests: count,
    };
  }
  const linkedPullRequests = Object.values(development.pullRequestsByIssueId).reduce((sum, prs) => sum + prs.length, 0);
  const checked = development.truncated
    ? `Checked the first ${development.checkedIssueCount} ${issues} for linked pull requests.`
    : `Checked ${development.checkedIssueCount} ${issues} for linked pull requests.`;
  // Teamwork Graph returns empty results (not an error) when a scope is not
  // granted, so "none found" is reported with that caveat.
  const caveat =
    linkedPullRequests === 0 && development.checkedIssueCount > 0
      ? ' None were found. If a development tool such as GitHub is connected, check that an admin has approved ReleaseGuard\'s Teamwork Graph access.'
      : '';
  return {
    status: 'available',
    source: 'teamwork_graph',
    detail: checked + caveat,
    checkedIssues: development.checkedIssueCount,
    linkedPullRequests,
  };
}

function pullRequestName(pr: LinkedPullRequest): string {
  return pr.displayId ? `#${pr.displayId.replace(/^#/, '')}` : `"${pr.title}"`;
}

function pullRequestEvidence(pr: LinkedPullRequest): EvidenceReference {
  return {
    provider: 'development',
    externalId: pr.id,
    title: `${pr.displayId ? `${pullRequestName(pr)} ` : ''}${pr.title} (${pr.status.toLowerCase()})`,
    path: pr.url ?? '',
  };
}

function isRemediationIssue(issue: ReleaseIssue): boolean {
  return issue.labels.some((label) => label.toLowerCase() === REMEDIATION_LABEL);
}

function isUnresolved(issue: IssueSummary): boolean {
  // Only Jira's explicit "new"/"indeterminate" categories count as unresolved;
  // an unknown category is never treated as a risk.
  return issue.statusCategory === 'new' || issue.statusCategory === 'indeterminate';
}

function issueEvidence(issue: IssueSummary): EvidenceReference {
  return { provider: 'jira', externalId: issue.key, title: `${issue.key}: ${issue.summary}`, path: issue.path };
}

function uniqueByKey(issues: ReadonlyArray<ReleaseIssue>): ReleaseIssue[] {
  const byKey = new Map<string, ReleaseIssue>();
  for (const issue of issues) {
    if (!byKey.has(issue.key)) {
      byKey.set(issue.key, issue);
    }
  }
  return [...byKey.values()];
}

/** Highest points first, then by id so the order is stable. */
function compareFindings(a: RiskFinding, b: RiskFinding): number {
  return b.riskPoints - a.riskPoints || a.id.localeCompare(b.id);
}

/** Formats a date as YYYY-MM-DD in UTC, matching Jira's due-date format. */
export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

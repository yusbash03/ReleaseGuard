import type { RiskCategory, RiskClassification, Severity } from '../shared/contracts';

/**
 * Centralised, versioned configuration for the deterministic risk engine.
 *
 * Every number that influences a risk score lives here, so scoring stays
 * transparent and easy to change. If you change any value, bump
 * `ANALYSIS_VERSION` so stored analyses record which rules produced them.
 */

export const ANALYSIS_VERSION = 'rules-2026.12.3';

/** Maximum possible risk score. */
export const MAX_RISK_SCORE = 100;

export interface RiskRule {
  category: RiskCategory;
  /** Human-readable name shown in the UI. */
  label: string;
  /** Points added for each finding of this category. */
  points: number;
  severity: Severity;
}

export const RISK_RULES: Record<RiskCategory, RiskRule> = {
  critical_unresolved_issue: {
    category: 'critical_unresolved_issue',
    label: 'Critical unresolved issues',
    points: 25,
    severity: 'critical',
  },
  high_priority_unresolved_issue: {
    category: 'high_priority_unresolved_issue',
    label: 'High-priority unresolved issues',
    points: 15,
    severity: 'high',
  },
  blocked_dependency: {
    category: 'blocked_dependency',
    label: 'Blocked dependencies',
    points: 20,
    severity: 'high',
  },
  overdue_task: {
    category: 'overdue_task',
    label: 'Overdue work',
    points: 15,
    severity: 'medium',
  },
  unmerged_pull_request: {
    category: 'unmerged_pull_request',
    label: 'Done issues with unmerged pull requests',
    points: 15,
    severity: 'high',
  },
  missing_required_approval: {
    category: 'missing_required_approval',
    label: 'Missing required approvals',
    points: 15,
    severity: 'high',
  },
  missing_release_requirement: {
    category: 'missing_release_requirement',
    label: 'Missing release requirements',
    points: 10,
    severity: 'medium',
  },
  documentation_inconsistency: {
    category: 'documentation_inconsistency',
    label: 'Documentation inconsistencies',
    points: 10,
    severity: 'medium',
  },
};

/**
 * Score bands, checked from the top down. A score belongs to the first band
 * whose `minScore` it reaches: 0–24 low, 25–49 moderate, 50–74 high,
 * 75–100 critical.
 */
export const CLASSIFICATION_BANDS: ReadonlyArray<{ minScore: number; classification: RiskClassification }> = [
  { minScore: 75, classification: 'critical' },
  { minScore: 50, classification: 'high' },
  { minScore: 25, classification: 'moderate' },
  { minScore: 0, classification: 'low' },
];

/**
 * Jira priority names (compared case-insensitively) that count as critical
 * or high. Jira Cloud's defaults are Highest, High, Medium, Low and Lowest;
 * "Blocker", "Critical" and "Major" cover common older/custom schemes.
 */
export const CRITICAL_PRIORITY_NAMES: ReadonlyArray<string> = ['highest', 'blocker', 'critical'];
export const HIGH_PRIORITY_NAMES: ReadonlyArray<string> = ['high', 'major'];

/**
 * Jira issue link types treated as "blocking" relationships. Only these are
 * used to infer blocked dependencies; other link types (e.g. "Relates") are
 * ignored, so ReleaseGuard never invents a dependency.
 * Compared case-insensitively against the link type *name*.
 */
export const BLOCKING_LINK_TYPE_NAMES: ReadonlyArray<string> = ['blocks'];

/** Maximum number of release issues fetched and analysed in one run. */
export const MAX_ISSUES_PER_ANALYSIS = 500;

/**
 * Maximum number of Done issues whose linked pull requests are read from
 * Teamwork Graph in one analysis (one GraphQL field per issue). Keeps the
 * analysis fast and well inside platform limits.
 */
export const MAX_DEVELOPMENT_ISSUES = 100;

/** Pull request states that mean the code is not merged yet. */
export const UNMERGED_PULL_REQUEST_STATUSES: ReadonlyArray<string> = ['OPEN', 'DRAFT'];

/**
 * ReleaseGuard API contracts: the Data Transfer Objects (DTOs) exchanged
 * between the Custom UI frontend and the backend resolvers.
 *
 * SINGLE SOURCE OF TRUTH
 * ----------------------
 * This file is copied verbatim into the frontend
 * (`static/releaseguard/src/types/contracts.ts`) by
 * `static/releaseguard/scripts/sync-contracts.js`, which runs automatically
 * before the frontend builds or type-checks. Edit THIS file only.
 *
 * Because it is shared with browser code, this file must:
 *   - contain only types and plain constants,
 *   - import nothing (no Node, Forge or third-party modules).
 */

// ---------------------------------------------------------------------------
// Resolver envelope
// ---------------------------------------------------------------------------

/** Machine-readable error codes that every resolver may return. */
export type ErrorCode =
  | 'INVALID_INPUT'
  | 'PERMISSION_DENIED'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'UPSTREAM_ERROR'
  | 'NO_PROJECT_CONTEXT'
  | 'STORAGE_ERROR'
  /** The request conflicts with current state, e.g. an action was already done. */
  | 'CONFLICT'
  | 'INTERNAL_ERROR';

export interface ResolverError {
  code: ErrorCode;
  /** Safe, user-facing message. Never contains secrets or raw API bodies. */
  message: string;
}

/**
 * Every resolver returns this envelope instead of throwing, because errors
 * thrown in a Forge resolver reach the frontend as an opaque failure.
 */
export type ResolverResult<T> = { ok: true; data: T } | { ok: false; error: ResolverError };

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

export interface HealthResponse {
  success: boolean;
  application: string;
  version: string;
  /** Forge environment, e.g. "DEVELOPMENT". */
  environment: string;
  message: string;
  /** ISO-8601 timestamp. */
  timestamp: string;
}

// ---------------------------------------------------------------------------
// Projects, releases and issues
// ---------------------------------------------------------------------------

export interface ProjectSummary {
  id: string;
  key: string;
  name: string;
}

export type ReleaseStatus = 'unreleased' | 'released' | 'archived';

export interface ReleaseSummary {
  /** Jira version id. */
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  /** YYYY-MM-DD, as stored in Jira. */
  startDate: string | null;
  /** YYYY-MM-DD, as stored in Jira. */
  releaseDate: string | null;
  status: ReleaseStatus;
  /** Jira's own flag: unreleased and past its release date. */
  overdue: boolean;
}

/** Jira status category: "new" (To Do), "indeterminate" (In Progress), "done". */
export type StatusCategory = 'new' | 'indeterminate' | 'done' | 'unknown';

export interface PersonRef {
  accountId: string;
  displayName: string;
}

export interface IssueSummary {
  id: string;
  key: string;
  summary: string;
  issueType: string;
  status: string;
  statusCategory: StatusCategory;
  priority: string | null;
  /** YYYY-MM-DD */
  dueDate: string | null;
  assignee: PersonRef | null;
  /** Relative path to the issue, e.g. "/browse/ABC-1". */
  path: string;
}

export interface ReleaseDetails {
  project: ProjectSummary;
  release: ReleaseSummary;
  issues: IssueSummary[];
  /** True if Jira returned more issues than ReleaseGuard analyses at once. */
  truncated: boolean;
}

// ---------------------------------------------------------------------------
// Risk analysis
// ---------------------------------------------------------------------------

export type RiskCategory =
  | 'critical_unresolved_issue'
  | 'high_priority_unresolved_issue'
  | 'blocked_dependency'
  | 'overdue_task'
  /** A Done issue whose linked pull request is still open (from Teamwork Graph). */
  | 'unmerged_pull_request'
  | 'missing_required_approval'
  | 'missing_release_requirement'
  | 'documentation_inconsistency';

export type Severity = 'critical' | 'high' | 'medium' | 'low';

export type RiskClassification = 'low' | 'moderate' | 'high' | 'critical';

export type ReadinessStatus = 'ready' | 'at_risk' | 'not_ready';

export interface EvidenceReference {
  /** Where the evidence lives. "development" = a pull request in a connected tool (e.g. GitHub). */
  provider: 'jira' | 'confluence' | 'development';
  /** Jira issue key, Confluence page id, pull request id, etc. */
  externalId: string;
  title: string;
  /**
   * Relative path inside the Atlassian site, e.g. "/browse/ABC-1", or, for
   * development evidence, the absolute https URL of the pull request (or ""
   * when the connected tool gave none).
   */
  path: string;
}

export interface RiskFinding {
  /** Deterministic id: `${category}:${primary evidence id}`. */
  id: string;
  releaseId: string;
  category: RiskCategory;
  severity: Severity;
  title: string;
  description: string;
  /** Points this finding contributes before the 100-point cap. */
  riskPoints: number;
  /** Primary evidence (the record the finding is about). */
  source: EvidenceReference;
  /** Further supporting evidence, e.g. the issues blocking this one. */
  relatedEvidence: EvidenceReference[];
  owner: PersonRef | null;
  recommendation: string;
  status: 'open';
  detectedAt: string;
}

/** Result of one risk check. Checks we cannot evaluate are reported, not guessed. */
export interface RiskCheckResult {
  category: RiskCategory;
  label: string;
  status: 'evaluated' | 'not_evaluated';
  /** Number of findings this check produced (0 when not evaluated). */
  findingCount: number;
  /** Why the check was not evaluated, or how it was evaluated. */
  detail: string;
}

export interface DependencyEdge {
  /** The issue that is blocked (in this release). */
  blocked: IssueSummary;
  /** The issue doing the blocking (may be outside the release). */
  blocker: IssueSummary;
  /** Jira link type name, e.g. "Blocks". */
  linkType: string;
  blockerInRelease: boolean;
  /** True while the blocker is not in a "done" status category. */
  unresolved: boolean;
}

export interface DependencySummary {
  edges: DependencyEdge[];
  unresolvedCount: number;
  /** Issue keys of the longest unresolved blocking chain found (blocker first). */
  longestChain: string[];
}

export interface AnalysisCounts {
  evaluatedIssues: number;
  unresolvedIssues: number;
  criticalFindings: number;
  highFindings: number;
  otherFindings: number;
}

export interface ReleaseAnalysis {
  /** Version of the scoring rules used, so old results can be interpreted. */
  analysisVersion: string;
  project: ProjectSummary;
  release: ReleaseSummary;
  riskScore: number;
  /** Sum of points before the cap; shows how far over 100 a release is. */
  uncappedScore: number;
  /**
   * Keys of unresolved issues ReleaseGuard created to fix an existing finding
   * (label "releaseguard"). They are not scored separately, because their
   * risk is already counted on the issue they remediate.
   */
  remediationIssueKeys: string[];
  riskClassification: RiskClassification;
  readinessStatus: ReadinessStatus;
  findings: RiskFinding[];
  checks: RiskCheckResult[];
  dependencies: DependencySummary;
  counts: AnalysisCounts;
  truncated: boolean;
  evaluatedAt: string;
  /** Whether pull request data from Teamwork Graph was available for this analysis. */
  development: DevelopmentSummary;
  /** The previous stored analysis for this release, if any (for change tracking). */
  previous: AnalysisHistoryEntry | null;
  /**
   * Non-fatal problems, e.g. the analysis worked but could not be saved to
   * history. Shown to the user so partial failures are never silent.
   */
  warnings: string[];
}

/**
 * Development data (pull requests linked to release issues) read from
 * Atlassian Teamwork Graph. Optional: when unavailable, the pull request
 * check is reported as not evaluated and the rest of the analysis is unaffected.
 */
export interface DevelopmentSummary {
  status: 'available' | 'unavailable';
  /**
   * Where the data came from: Teamwork Graph (pull request details), or the
   * Jira development information fallback (only "has an open pull request").
   */
  source: 'teamwork_graph' | 'jira_development' | null;
  /** Plain-language explanation, e.g. why the data was unavailable. */
  detail: string;
  /** Done issues whose linked pull requests were checked. */
  checkedIssues: number;
  /**
   * Teamwork Graph: pull requests found linked to those issues.
   * Jira fallback: issues with at least one open pull request.
   */
  linkedPullRequests: number;
}

/**
 * What ReleaseGuard stores per analysis. Deliberately contains no issue
 * summaries or other Jira content, so stored data never reveals records
 * that another user is not allowed to see.
 */
export interface AnalysisHistoryEntry {
  releaseId: string;
  analysisVersion: string;
  riskScore: number;
  riskClassification: RiskClassification;
  readinessStatus: ReadinessStatus;
  counts: AnalysisCounts;
  evaluatedAt: string;
}

// ---------------------------------------------------------------------------
// Remediation actions
// ---------------------------------------------------------------------------

/** Jira changes ReleaseGuard can make on a user's behalf, after confirmation. */
export type RemediationActionType = 'add_comment' | 'create_remediation_issue';

/** What the current user is allowed to do in this project (from Jira's "my permissions"). */
export interface ActionPermissions {
  addComments: boolean;
  createIssues: boolean;
  linkIssues: boolean;
}

/** Exactly what an action will do, shown to the user before they confirm. */
export interface ActionPreview {
  releaseId: string;
  findingId: string;
  actionType: RemediationActionType;
  /** Issue the comment is added to, or the issue the new issue is linked to. */
  targetIssueKey: string;
  /** Summary of the issue to be created (create_remediation_issue only). */
  newIssueSummary: string | null;
  /** The comment or description text, paragraph by paragraph. */
  paragraphs: string[];
}

export type ActionStatus = 'succeeded' | 'partially_succeeded' | 'failed';

/** Record of one executed action, kept in the action history. */
export interface ActionExecution {
  id: string;
  releaseId: string;
  findingId: string;
  actionType: RemediationActionType;
  /** Atlassian account id of the user who confirmed the action (from the Forge context). */
  requestedBy: string;
  executedAt: string;
  status: ActionStatus;
  /** The Jira record created, verified by reading it back. */
  result: { issueKey: string; path: string; detail: string } | null;
  errorMessage: string | null;
}

export interface ActionAvailability {
  permissions: ActionPermissions;
  /** Newest first. */
  executions: ActionExecution[];
}

// ---------------------------------------------------------------------------
// Resolver payloads (validated on the backend with zod)
// ---------------------------------------------------------------------------

export interface ReleaseIdPayload {
  releaseId: string;
}

export interface ActionPayload {
  releaseId: string;
  findingId: string;
  actionType: RemediationActionType;
}

export interface ExecuteActionPayload extends ActionPayload {
  /** Must be literally `true`: the user confirmed the exact preview. */
  confirmed: true;
}

import type { EvidenceReference, ProjectSummary, ReleaseStatus, ReleaseSummary, RiskFinding, Severity } from '../shared/contracts';
import { AppError } from '../shared/errors';
import type { JiraRepository } from '../infrastructure/jira/jiraRepository';
import { logger } from '../infrastructure/logging/logger';
import type { ReleaseService } from './releaseService';

/**
 * Use cases behind the ReleaseGuard Rovo agent (and, later, MCP tools).
 *
 * The agent talks to people in natural language, so they refer to projects
 * and releases by key and name ("RD", "v1.0") rather than by numeric id.
 * This service turns those references into ids and then reuses the
 * ReleaseService, so the agent gets exactly the same deterministic analysis
 * as the ReleaseGuard page. It adds no scoring logic of its own.
 *
 * Everything here is read-only. In particular it calls `computeAnalysis`,
 * which does NOT write analysis history: a chat question should not change
 * stored state. Jira changes stay in the ReleaseGuard page, behind an
 * explicit confirmation dialog.
 *
 * Results are plain JSON objects. Rovo turns them into a natural-language
 * answer, so field names are descriptive and links are absolute.
 */

export interface ReleaseAssistantDeps {
  releases: ReleaseService;
  jira: JiraRepository;
}

/** Maximum findings returned to the agent, to keep responses focused (all are counted). */
export const MAX_AGENT_FINDINGS = 10;
/** Maximum releases returned by the list action. */
export const MAX_AGENT_RELEASES = 25;

export interface AgentRelease {
  name: string;
  status: ReleaseStatus;
  releaseDate: string | null;
  overdue: boolean;
}

export interface AgentReleaseList {
  project: { key: string; name: string };
  releases: AgentRelease[];
  /** Number of releases not listed because of MAX_AGENT_RELEASES. */
  omittedReleases: number;
}

export interface AgentFinding {
  severity: Severity;
  title: string;
  issueKey: string;
  /** Absolute link to the evidence, or a site-relative path if the site URL is unavailable. */
  issueUrl: string;
  owner: string | null;
  riskPoints: number;
  recommendation: string;
  /** Other evidence, e.g. the issues blocking this one or unmerged pull requests, with links. */
  relatedEvidence: Array<{ title: string; url: string }>;
}

export interface AgentReleaseRisk {
  project: { key: string; name: string };
  release: AgentRelease;
  riskScore: number;
  riskClassification: string;
  readinessStatus: string;
  analysisVersion: string;
  evaluatedAt: string;
  issueCounts: { evaluated: number; unresolved: number };
  findingCounts: { critical: number; high: number; other: number; total: number };
  /** The highest-scoring findings, most points first. */
  topFindings: AgentFinding[];
  /** Checks ReleaseGuard did not run; the agent must not present these as passed. */
  notEvaluatedChecks: string[];
  dependencies: { unresolvedBlockingLinks: number; longestBlockingChain: string[] };
  /** Whether linked pull requests (Teamwork Graph) were checked, and why not if not. */
  pullRequestCheck: {
    status: 'available' | 'unavailable';
    /** teamwork_graph: with pull request links; jira_development: fallback, only "has an open pull request". */
    source: 'teamwork_graph' | 'jira_development' | null;
    detail: string;
    linkedPullRequests: number;
  };
  /** Issues created by ReleaseGuard to fix a finding; not scored separately. */
  remediationInProgress: string[];
  /** True when the release had more issues than ReleaseGuard analyses. */
  truncated: boolean;
  /** Facts the agent should relay about how this result was produced. */
  notes: string[];
}

export class ReleaseAssistantService {
  constructor(private readonly deps: ReleaseAssistantDeps) {}

  /** Lists a project's releases: unreleased first, soonest release date first. */
  async listReleases(projectRef: string): Promise<AgentReleaseList> {
    const project = await this.deps.jira.getProjectByKeyOrId(projectRef);
    const releases = await this.deps.releases.listReleases(project.id);
    return {
      project: { key: project.key, name: project.name },
      releases: releases.slice(0, MAX_AGENT_RELEASES).map(toAgentRelease),
      omittedReleases: Math.max(0, releases.length - MAX_AGENT_RELEASES),
    };
  }

  /**
   * Runs the deterministic risk analysis on one release, on live Jira data.
   * With no release name, analyses the next unreleased release.
   */
  async getReleaseRisk(projectRef: string, releaseRef: string | undefined): Promise<AgentReleaseRisk> {
    const project = await this.deps.jira.getProjectByKeyOrId(projectRef);
    const releases = await this.deps.releases.listReleases(project.id);
    const release = pickRelease(project, releases, releaseRef);

    const [analysis, baseUrl] = await Promise.all([
      this.deps.releases.computeAnalysis(project.id, release.id),
      this.siteBaseUrl(),
    ]);
    const { result } = analysis;

    // Highest points first; ties broken by issue key so output is deterministic.
    const ranked = [...result.findings].sort(
      (a, b) => b.riskPoints - a.riskPoints || a.source.externalId.localeCompare(b.source.externalId)
    );

    const notes = [
      'Score from deterministic rules on live Jira data; no AI was used to score.',
      'Only issues the requesting user can see in Jira were analysed.',
      'This chat analysis is not saved to ReleaseGuard history. Use Analyze release on the ReleaseGuard project page to record it.',
    ];
    if (analysis.truncated) {
      notes.push('The release has more issues than ReleaseGuard analyses at once; only the first ones were analysed.');
    }
    if (ranked.length > MAX_AGENT_FINDINGS) {
      notes.push(`Only the top ${MAX_AGENT_FINDINGS} of ${ranked.length} findings are listed.`);
    }
    if (!baseUrl) {
      notes.push('Issue links are relative to the Jira site because the site URL could not be read.');
    }

    logger.info('agent.release_risk', { releaseId: release.id, riskScore: result.riskScore, findings: ranked.length });

    return {
      project: { key: project.key, name: project.name },
      release: toAgentRelease(release),
      riskScore: result.riskScore,
      riskClassification: result.riskClassification,
      readinessStatus: result.readinessStatus,
      analysisVersion: result.analysisVersion,
      evaluatedAt: analysis.evaluatedAt.toISOString(),
      issueCounts: { evaluated: result.counts.evaluatedIssues, unresolved: result.counts.unresolvedIssues },
      findingCounts: {
        critical: result.counts.criticalFindings,
        high: result.counts.highFindings,
        other: result.counts.otherFindings,
        total: ranked.length,
      },
      topFindings: ranked.slice(0, MAX_AGENT_FINDINGS).map((finding) => toAgentFinding(finding, baseUrl)),
      notEvaluatedChecks: result.checks.filter((check) => check.status === 'not_evaluated').map((check) => check.label),
      dependencies: {
        unresolvedBlockingLinks: result.dependencies.unresolvedCount,
        longestBlockingChain: result.dependencies.longestChain,
      },
      pullRequestCheck: {
        status: result.development.status,
        source: result.development.source,
        detail: result.development.detail,
        linkedPullRequests: result.development.linkedPullRequests,
      },
      remediationInProgress: result.remediationIssueKeys,
      truncated: analysis.truncated,
      notes,
    };
  }

  /** Links are a convenience: if the site URL cannot be read, fall back to relative paths. */
  private async siteBaseUrl(): Promise<string | null> {
    try {
      return await this.deps.jira.getSiteBaseUrl();
    } catch (error) {
      logger.warn('agent.site_url.unavailable', { code: error instanceof AppError ? error.code : 'UNKNOWN' });
      return null;
    }
  }
}

/**
 * Chooses the release the user meant.
 *   - No name: the next unreleased release (the list is sorted soonest first).
 *   - A name: an exact, case-insensitive match, or the release id.
 * Anything else is an error that lists the valid names, so the agent can ask
 * the user to pick one instead of guessing.
 */
export function pickRelease(project: ProjectSummary, releases: ReleaseSummary[], releaseRef: string | undefined): ReleaseSummary {
  const ref = releaseRef?.trim();
  if (!ref) {
    const next = releases.find((release) => release.status === 'unreleased');
    if (!next) {
      throw new AppError('NOT_FOUND', `Project ${project.key} has no unreleased releases. Name a release to analyse.${availableNames(releases)}`);
    }
    return next;
  }
  const wanted = ref.toLowerCase();
  const matches = releases.filter((release) => release.name.toLowerCase() === wanted || release.id === ref);
  const [match] = matches;
  if (matches.length === 1 && match) {
    return match;
  }
  if (matches.length > 1) {
    throw new AppError('CONFLICT', `More than one release in ${project.key} is called "${ref}".`);
  }
  throw new AppError('NOT_FOUND', `Project ${project.key} has no release called "${ref}".${availableNames(releases)}`);
}

function availableNames(releases: ReleaseSummary[]): string {
  if (releases.length === 0) {
    return ' The project has no releases.';
  }
  const names = releases.slice(0, MAX_AGENT_RELEASES).map((release) => release.name);
  return ` Available releases: ${names.join(', ')}.`;
}

function toAgentRelease(release: ReleaseSummary): AgentRelease {
  return { name: release.name, status: release.status, releaseDate: release.releaseDate, overdue: release.overdue };
}

/** Jira evidence has site-relative paths; development evidence already has an absolute URL. */
function evidenceUrl(evidence: EvidenceReference, baseUrl: string | null): string {
  return evidence.provider === 'development' ? evidence.path : `${baseUrl ?? ''}${evidence.path}`;
}

function toAgentFinding(finding: RiskFinding, baseUrl: string | null): AgentFinding {
  return {
    severity: finding.severity,
    title: finding.title,
    issueKey: finding.source.externalId,
    issueUrl: evidenceUrl(finding.source, baseUrl),
    owner: finding.owner?.displayName ?? null,
    riskPoints: finding.riskPoints,
    recommendation: finding.recommendation,
    relatedEvidence: finding.relatedEvidence.map((evidence) => ({ title: evidence.title, url: evidenceUrl(evidence, baseUrl) })),
  };
}

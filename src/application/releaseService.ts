import type { AnalysisHistoryEntry, ProjectSummary, ReleaseAnalysis, ReleaseDetails, ReleaseSummary } from '../shared/contracts';
import { AppError } from '../shared/errors';
import { analyzeRelease, type EngineResult } from '../domain/riskEngine';
import { MAX_ISSUES_PER_ANALYSIS } from '../domain/riskRules';
import type { JiraRepository } from '../infrastructure/jira/jiraRepository';
import type { DevelopmentRepository } from '../infrastructure/teamworkGraph/developmentRepository';
import type { AnalysisHistoryRepository } from '../infrastructure/storage/analysisHistoryRepository';
import { logger } from '../infrastructure/logging/logger';

/**
 * Application service: the use cases behind the UI (and, later, the Rovo
 * agent and MCP tools). It coordinates Jira access, the pure risk engine and
 * storage, but contains no scoring rules itself.
 *
 * Every method takes the projectId from the trusted Forge context (see
 * `src/resolvers/context.ts`), never from user input.
 */

export interface ReleaseServiceDeps {
  jira: JiraRepository;
  history: AnalysisHistoryRepository;
  /** Pull requests from Teamwork Graph. Optional data: failures never break the analysis. */
  development: DevelopmentRepository;
  /** Injected clock so tests are deterministic. */
  now: () => Date;
}

export interface ComputedAnalysis {
  project: ProjectSummary;
  release: ReleaseSummary;
  truncated: boolean;
  evaluatedAt: Date;
  result: EngineResult;
}

export class ReleaseService {
  constructor(private readonly deps: ReleaseServiceDeps) {}

  getProject(projectId: string): Promise<ProjectSummary> {
    return this.deps.jira.getProject(projectId);
  }

  /** Unreleased first (soonest release date first), then released, then archived. */
  async listReleases(projectId: string): Promise<ReleaseSummary[]> {
    const versions = await this.deps.jira.listVersions(projectId);
    const statusOrder = { unreleased: 0, released: 1, archived: 2 } as const;
    return [...versions].sort((a, b) => {
      const byStatus = statusOrder[a.status] - statusOrder[b.status];
      if (byStatus !== 0) {
        return byStatus;
      }
      // Unreleased: soonest first; others: most recent first. Undated last.
      const aDate = a.releaseDate ?? '';
      const bDate = b.releaseDate ?? '';
      if (aDate === bDate) {
        return a.name.localeCompare(b.name);
      }
      if (!aDate) return 1;
      if (!bDate) return -1;
      return a.status === 'unreleased' ? aDate.localeCompare(bDate) : bDate.localeCompare(aDate);
    });
  }

  async getReleaseDetails(projectId: string, releaseId: string): Promise<ReleaseDetails> {
    const { project, release } = await this.loadRelease(projectId, releaseId);
    const { issues, truncated } = await this.deps.jira.searchReleaseIssues(projectId, releaseId, MAX_ISSUES_PER_ANALYSIS);
    return {
      project,
      release,
      issues: issues.map(({ blockedBy: _ignored, labels: _labels, ...summary }) => summary),
      truncated,
    };
  }

  /**
   * Runs the risk engine on live Jira data WITHOUT recording history.
   * Used by remediation actions to re-check that a finding still applies.
   */
  async computeAnalysis(projectId: string, releaseId: string): Promise<ComputedAnalysis> {
    const { project, release } = await this.loadRelease(projectId, releaseId);
    const { issues, truncated } = await this.deps.jira.searchReleaseIssues(projectId, releaseId, MAX_ISSUES_PER_ANALYSIS);
    // Only Done issues are checked for unmerged pull requests.
    const development = await this.deps.development.getLinkedPullRequests(issues.filter((issue) => issue.statusCategory === 'done'));
    const evaluatedAt = this.deps.now();
    const result = analyzeRelease({ project, release, issues, truncated, development }, evaluatedAt);
    return { project, release, truncated, evaluatedAt, result };
  }

  async analyzeRelease(projectId: string, releaseId: string): Promise<ReleaseAnalysis> {
    const { project, release, truncated, evaluatedAt, result } = await this.computeAnalysis(projectId, releaseId);
    const warnings: string[] = [];
    if (truncated) {
      warnings.push(`This release has more than ${MAX_ISSUES_PER_ANALYSIS} issues. Only the first ${MAX_ISSUES_PER_ANALYSIS} were analysed.`);
    }

    // History is useful but optional: if storage fails, still return the
    // analysis and tell the user, rather than failing the whole request.
    let previous: AnalysisHistoryEntry | null = null;
    const entry: AnalysisHistoryEntry = {
      releaseId,
      analysisVersion: result.analysisVersion,
      riskScore: result.riskScore,
      riskClassification: result.riskClassification,
      readinessStatus: result.readinessStatus,
      counts: result.counts,
      evaluatedAt: evaluatedAt.toISOString(),
    };
    try {
      const history = await this.deps.history.list(projectId, releaseId);
      previous = history[0] ?? null;
      await this.deps.history.append(projectId, entry);
    } catch (error) {
      logger.warn('analysis.history.unavailable', { releaseId, code: error instanceof AppError ? error.code : 'UNKNOWN' });
      warnings.push('The analysis could not be saved to history, so it will not appear under Activity.');
    }

    logger.info('analysis.completed', {
      releaseId,
      riskScore: result.riskScore,
      findings: result.findings.length,
      issues: result.counts.evaluatedIssues,
    });

    return {
      ...result,
      project,
      release,
      truncated,
      evaluatedAt: entry.evaluatedAt,
      previous,
      warnings,
    };
  }

  /** Project and release metadata, after checking the release belongs to the project. */
  getReleaseMeta(projectId: string, releaseId: string): Promise<{ project: ProjectSummary; release: ReleaseSummary }> {
    return this.loadRelease(projectId, releaseId);
  }

  async getAnalysisHistory(projectId: string, releaseId: string): Promise<AnalysisHistoryEntry[]> {
    // Check the release belongs to this project (and that the user can see it)
    // before revealing any stored data about it.
    await this.loadRelease(projectId, releaseId);
    return this.deps.history.list(projectId, releaseId);
  }

  /**
   * Loads the project and release, and checks the release belongs to the
   * project. Without this check, a crafted request from one project page
   * could analyse another project's release.
   */
  private async loadRelease(projectId: string, releaseId: string): Promise<{ project: ProjectSummary; release: ReleaseSummary }> {
    const [project, release] = await Promise.all([this.deps.jira.getProject(projectId), this.deps.jira.getVersion(releaseId)]);
    if (release.projectId !== project.id) {
      throw new AppError('NOT_FOUND', 'That release does not belong to this project.');
    }
    return { project, release };
  }
}

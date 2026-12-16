import type {
  ActionAvailability,
  ActionExecution,
  ActionPermissions,
  ActionPreview,
  RemediationActionType,
  RiskFinding,
} from '../shared/contracts';
import { AppError } from '../shared/errors';
import { buildRemediationContent, REMEDIATION_LABEL, type RemediationContent } from '../domain/remediation';
import type { JiraActionsRepository } from '../infrastructure/jira/jiraActionsRepository';
import { issuePath } from '../infrastructure/jira/jiraMappers';
import { logger } from '../infrastructure/logging/logger';
import type { ActionKey, ActionRepository } from '../infrastructure/storage/actionRepository';
import type { ComputedAnalysis, ReleaseService } from './releaseService';

/**
 * Remediation actions: user-confirmed changes to Jira.
 *
 * Safety rules enforced here (not in the UI):
 *   1. The browser only names a finding; the backend re-runs the analysis on
 *      live Jira data and acts only if that finding still exists. The text
 *      written to Jira is built server-side from that fresh finding.
 *   2. The user's Jira permissions are checked before acting, and the write
 *      itself runs as the user (asUser), so Jira enforces them again.
 *   3. `execute` requires `confirmed: true` (validated in the resolver).
 *   4. An atomic claim stops the same action running twice.
 *   5. Results are verified by reading them back from Jira. Success is only
 *      reported when the record is confirmed to exist.
 *   6. Every attempt, including failures, is recorded in the action history.
 */

export interface ActionServiceDeps {
  releases: ReleaseService;
  jiraActions: JiraActionsRepository;
  actions: ActionRepository;
  now: () => Date;
  newId: () => string;
}

export class ActionService {
  constructor(private readonly deps: ActionServiceDeps) {}

  async getAvailability(projectId: string, releaseId: string): Promise<ActionAvailability> {
    // Confirms the release belongs to the project (and the user can see it)
    // before revealing anything stored about it.
    await this.deps.releases.getReleaseMeta(projectId, releaseId);
    const [permissions, executions] = await Promise.all([
      this.deps.jiraActions.getMyPermissions(projectId),
      this.deps.actions.listHistory(projectId, releaseId),
    ]);
    return { permissions, executions };
  }

  async preview(projectId: string, releaseId: string, findingId: string, actionType: RemediationActionType): Promise<ActionPreview> {
    const { finding, analysis } = await this.loadFinding(projectId, releaseId, findingId);
    const content = buildRemediationContent(actionType, finding, analysis.release, analysis.result.analysisVersion);
    return { releaseId, findingId, actionType, ...content };
  }

  async execute(
    projectId: string,
    releaseId: string,
    findingId: string,
    actionType: RemediationActionType,
    accountId: string
  ): Promise<ActionExecution> {
    const { finding, analysis } = await this.loadFinding(projectId, releaseId, findingId);
    const permissions = await this.deps.jiraActions.getMyPermissions(projectId);
    assertPermitted(actionType, permissions);

    const key: ActionKey = { projectId, releaseId, findingId, actionType };
    const claim = await this.deps.actions.claim(key);
    if (!claim.claimed) {
      if (claim.existing.state === 'done') {
        const done = claim.existing.execution;
        throw new AppError('CONFLICT', `This action was already done${done.result ? ` (${done.result.issueKey})` : ''}, so it was not repeated.`);
      }
      throw new AppError('CONFLICT', 'This action is already running. Refresh in a moment to see the result.');
    }

    const content = buildRemediationContent(actionType, finding, analysis.release, analysis.result.analysisVersion);
    const base = {
      id: this.deps.newId(),
      releaseId,
      findingId,
      actionType,
      requestedBy: accountId,
      executedAt: this.deps.now().toISOString(),
    };

    let execution: ActionExecution;
    try {
      const outcome =
        actionType === 'add_comment'
          ? await this.addComment(content)
          : await this.createRemediationIssue(projectId, analysis.release.id, content, permissions);
      execution = { ...base, ...outcome, errorMessage: null };
    } catch (error) {
      const message = error instanceof AppError ? error.message : 'Jira rejected the change.';
      execution = { ...base, status: 'failed', result: null, errorMessage: message };
      logger.warn('action.failed', { actionType, code: error instanceof AppError ? error.code : 'UNKNOWN' });
    }

    // Record the outcome. A succeeded (or partly succeeded) action keeps its
    // claim so it cannot be repeated; a failed one releases it for retry.
    try {
      if (execution.status === 'failed') {
        await this.deps.actions.release(key);
      } else {
        await this.deps.actions.complete(key, execution);
      }
      await this.deps.actions.appendHistory(projectId, execution);
    } catch (error) {
      // The Jira change (if any) already happened; never hide that from the user.
      logger.error('action.history.write_failed', { actionType, code: error instanceof AppError ? error.code : 'UNKNOWN' });
      if (execution.status !== 'failed' && execution.result) {
        execution = { ...execution, result: { ...execution.result, detail: `${execution.result.detail} (Not saved to action history.)` } };
      }
    }

    logger.info('action.completed', { actionType, status: execution.status });
    return execution;
  }

  // ---------------------------------------------------------------------

  /** Re-analyses the release and returns the finding, or explains why it no longer applies. */
  private async loadFinding(projectId: string, releaseId: string, findingId: string): Promise<{ finding: RiskFinding; analysis: ComputedAnalysis }> {
    const analysis = await this.deps.releases.computeAnalysis(projectId, releaseId);
    const finding = analysis.result.findings.find((f) => f.id === findingId);
    if (!finding) {
      throw new AppError('CONFLICT', 'This finding no longer applies to the release. Re-analyze the release to see current findings.');
    }
    return { finding, analysis };
  }

  private async addComment(content: RemediationContent): Promise<Pick<ActionExecution, 'status' | 'result'>> {
    const commentId = await this.deps.jiraActions.addComment(content.targetIssueKey, content.paragraphs);
    const verified = await this.deps.jiraActions.commentExists(content.targetIssueKey, commentId);
    if (!verified) {
      throw new AppError('UPSTREAM_ERROR', `Jira accepted the comment on ${content.targetIssueKey}, but it could not be found afterwards.`);
    }
    return {
      status: 'succeeded',
      result: { issueKey: content.targetIssueKey, path: issuePath(content.targetIssueKey), detail: `Comment added to ${content.targetIssueKey}.` },
    };
  }

  private async createRemediationIssue(
    projectId: string,
    releaseId: string,
    content: RemediationContent,
    permissions: ActionPermissions
  ): Promise<Pick<ActionExecution, 'status' | 'result'>> {
    const issueTypeId = await this.deps.jiraActions.getRemediationIssueTypeId(projectId);
    const created = await this.deps.jiraActions.createIssue({
      projectId,
      issueTypeId,
      summary: content.newIssueSummary ?? `Resolve release risk on ${content.targetIssueKey}`,
      paragraphs: content.paragraphs,
      labels: [REMEDIATION_LABEL],
      fixVersionId: releaseId,
    });

    // From here on the issue exists, so any problem is a PARTIAL success:
    // the action must not be retried (that would create a duplicate issue).
    const problems: string[] = [];
    if (!created.fixVersionSet) {
      problems.push('the release could not be set as its Fix version');
    }

    let linkRequestSucceeded = false;
    if (permissions.linkIssues) {
      try {
        await this.deps.jiraActions.linkRelated(created.key, content.targetIssueKey);
        linkRequestSucceeded = true;
      } catch {
        problems.push(`it could not be linked to ${content.targetIssueKey}`);
      }
    } else {
      problems.push(`you do not have permission to link it to ${content.targetIssueKey}`);
    }

    // Verify by reading the new issue back from Jira.
    const check = await this.deps.jiraActions.getIssueForCheck(created.key);
    const linkConfirmed = (check.fields.issuelinks ?? []).some(
      (link) => link.inwardIssue?.key === content.targetIssueKey || link.outwardIssue?.key === content.targetIssueKey
    );
    if (linkRequestSucceeded && !linkConfirmed) {
      problems.push(`the link to ${content.targetIssueKey} could not be confirmed`);
    }
    if (created.fixVersionSet && !(check.fields.fixVersions ?? []).some((v) => v.id === releaseId)) {
      problems.push('the Fix version could not be confirmed');
    }

    const detail =
      problems.length === 0
        ? `Created ${created.key}, linked to ${content.targetIssueKey} and added to the release.`
        : `Created ${created.key}, but ${problems.join(' and ')}.`;
    return {
      status: problems.length === 0 ? 'succeeded' : 'partially_succeeded',
      result: { issueKey: created.key, path: issuePath(created.key), detail },
    };
  }
}

function assertPermitted(actionType: RemediationActionType, permissions: ActionPermissions): void {
  if (actionType === 'add_comment' && !permissions.addComments) {
    throw new AppError('PERMISSION_DENIED', 'You do not have permission to add comments in this project.');
  }
  if (actionType === 'create_remediation_issue' && !permissions.createIssues) {
    throw new AppError('PERMISSION_DENIED', 'You do not have permission to create issues in this project.');
  }
}

import { route } from '@forge/api';
import { z } from 'zod';
import type { DevelopmentInfo } from '../../domain/model';
import { MAX_DEVELOPMENT_ISSUES } from '../../domain/riskRules';
import { AppError } from '../../shared/errors';
import { logger } from '../logging/logger';
import type { DevelopmentRepository } from '../teamworkGraph/developmentRepository';
import type { JiraClient } from './jiraClient';

/**
 * Fallback source of pull request data: Jira's own development information.
 *
 * When a development tool (GitHub, Bitbucket, ...) is connected to Jira, each
 * issue knows how many pull requests are linked to it, and JQL can filter on
 * it with the documented "Development" field:
 *
 *   issue in (<ids>) AND development[pullrequests].open > 0
 *
 * This uses the existing enhanced search endpoint (POST /rest/api/3/search/jql,
 * scope read:jira-work) as the current user. It only says WHICH issues have an
 * open pull request, not their titles or links, so it is used only when
 * Teamwork Graph (which has the details) is unavailable.
 */

const ISSUE_ID = /^\d{1,18}$/;

const searchIdsSchema = z.object({
  issues: z.array(z.object({ id: z.union([z.string(), z.number()]).transform(String) })),
});

export class JiraDevelopmentRepository implements DevelopmentRepository {
  constructor(private readonly client: JiraClient) {}

  async getLinkedPullRequests(issues: ReadonlyArray<{ id: string }>): Promise<DevelopmentInfo> {
    const valid = issues.filter((issue) => ISSUE_ID.test(issue.id));
    const checked = valid.slice(0, MAX_DEVELOPMENT_ISSUES);
    const base = { status: 'available', source: 'jira_development', checkedIssueCount: checked.length, truncated: valid.length > checked.length, teamworkGraphReason: '' } as const;
    if (checked.length === 0) {
      return { ...base, issueIdsWithOpenPullRequests: [] };
    }

    // Ids are validated numeric strings, so building the JQL from them is safe.
    const jql = `issue in (${checked.map((issue) => issue.id).join(',')}) AND development[pullrequests].open > 0`;
    try {
      // At most MAX_DEVELOPMENT_ISSUES (100) ids, so one page always holds every match.
      const page = await this.client.post(route`/rest/api/3/search/jql`, { jql, fields: ['summary'], maxResults: MAX_DEVELOPMENT_ISSUES }, searchIdsSchema);
      return { ...base, issueIdsWithOpenPullRequests: page.issues.map((issue) => issue.id) };
    } catch (error) {
      const code = error instanceof AppError ? error.code : 'UNKNOWN';
      logger.warn('jira_development.unavailable', { code });
      return { status: 'unavailable', reason: 'Jira could not search development information (is a development tool connected?).' };
    }
  }
}

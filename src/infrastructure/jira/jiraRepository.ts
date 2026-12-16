import { route } from '@forge/api';
import type { ProjectSummary, ReleaseSummary } from '../../shared/contracts';
import type { ReleaseIssue } from '../../domain/model';
import { AppError } from '../../shared/errors';
import type { JiraClient } from './jiraClient';
import { enrichBlockers, toProjectSummary, toReleaseIssue, toReleaseSummary } from './jiraMappers';
import { ISSUE_FIELDS, projectSchema, searchPageSchema, serverInfoSchema, versionPageSchema, versionSchema } from './jiraSchemas';

/**
 * Read access to the Jira data ReleaseGuard needs.
 *
 * Every method goes through the injected JiraClient. In production that
 * client uses `asUser()`, so Jira itself enforces the current user's
 * permissions: users only ever see projects, versions and issues they could
 * already see in Jira.
 */

/** Jira ids are numeric strings. Validating this also prevents JQL injection. */
const NUMERIC_ID = /^\d{1,18}$/;

/**
 * Jira project keys: an uppercase letter, then uppercase letters, digits or
 * underscores (Jira's default rule; 20 characters covers custom rules too).
 */
const PROJECT_KEY = /^[A-Z][A-Z0-9_]{0,19}$/;

function assertNumericId(value: string, what: string): void {
  if (!NUMERIC_ID.test(value)) {
    throw new AppError('INVALID_INPUT', `Invalid ${what}.`);
  }
}

export interface ReleaseIssuesResult {
  issues: ReleaseIssue[];
  truncated: boolean;
}

export class JiraRepository {
  constructor(private readonly client: JiraClient) {}

  async getProject(projectId: string): Promise<ProjectSummary> {
    assertNumericId(projectId, 'project id');
    const project = await this.client.get(route`/rest/api/3/project/${projectId}`, projectSchema);
    return toProjectSummary(project);
  }

  /**
   * Loads a project by key (e.g. "RD") or numeric id. Used by the Rovo agent,
   * where the user names the project in chat. The reference is validated
   * before it is put in the URL; Jira then applies the user's permissions.
   */
  async getProjectByKeyOrId(projectRef: string): Promise<ProjectSummary> {
    const ref = projectRef.trim().toUpperCase();
    if (!PROJECT_KEY.test(ref) && !NUMERIC_ID.test(ref)) {
      throw new AppError('INVALID_INPUT', 'That is not a valid Jira project key.');
    }
    const project = await this.client.get(route`/rest/api/3/project/${ref}`, projectSchema);
    return toProjectSummary(project);
  }

  /** The site's base URL, e.g. "https://example.atlassian.net", for absolute links. */
  async getSiteBaseUrl(): Promise<string> {
    const info = await this.client.get(route`/rest/api/3/serverInfo`, serverInfoSchema);
    return info.baseUrl.replace(/\/+$/, '');
  }

  /**
   * Lists every version of a project, following Jira's offset pagination
   * (`startAt` / `isLast`). A safety cap prevents runaway loops.
   */
  async listVersions(projectId: string): Promise<ReleaseSummary[]> {
    assertNumericId(projectId, 'project id');
    const pageSize = 50;
    const maxPages = 20;
    const versions: ReleaseSummary[] = [];

    for (let page = 0, startAt = 0; page < maxPages; page += 1) {
      const query = new URLSearchParams({ startAt: String(startAt), maxResults: String(pageSize), orderBy: '-releaseDate' });
      const result = await this.client.get(route`/rest/api/3/project/${projectId}/version?${query}`, versionPageSchema);
      versions.push(...result.values.map(toReleaseSummary));

      // Stop when Jira says this was the last page, or returned nothing.
      if (result.isLast !== false || result.values.length === 0) {
        break;
      }
      startAt += result.values.length;
    }
    return versions;
  }

  async getVersion(versionId: string): Promise<ReleaseSummary> {
    assertNumericId(versionId, 'release id');
    const version = await this.client.get(route`/rest/api/3/version/${versionId}`, versionSchema);
    return toReleaseSummary(version);
  }

  /**
   * Fetches the issues whose Fix Version is the given release, using the
   * enhanced JQL search endpoint and its `nextPageToken` pagination.
   * Stops at `maxIssues` and reports `truncated: true` if more exist.
   */
  async searchReleaseIssues(projectId: string, versionId: string, maxIssues: number): Promise<ReleaseIssuesResult> {
    assertNumericId(projectId, 'project id');
    assertNumericId(versionId, 'release id');

    // Both values are validated numeric ids, so interpolating them is safe.
    const jql = `project = ${projectId} AND fixVersion = ${versionId} ORDER BY key ASC`;
    const pageSize = 100;
    const issues: ReleaseIssue[] = [];
    let nextPageToken: string | undefined;
    let truncated = false;

    for (;;) {
      const page = await this.client.post(
        route`/rest/api/3/search/jql`,
        { jql, fields: ISSUE_FIELDS, maxResults: Math.min(pageSize, maxIssues - issues.length), ...(nextPageToken ? { nextPageToken } : {}) },
        searchPageSchema
      );
      issues.push(...page.issues.map(toReleaseIssue));

      const hasMore = Boolean(page.nextPageToken) && page.isLast !== true && page.issues.length > 0;
      if (!hasMore) {
        break;
      }
      if (issues.length >= maxIssues) {
        truncated = true;
        break;
      }
      nextPageToken = page.nextPageToken ?? undefined;
    }

    return { issues: enrichBlockers(issues), truncated };
  }
}

import { route } from '@forge/api';
import { z } from 'zod';
import type { ActionPermissions } from '../../shared/contracts';
import { AppError } from '../../shared/errors';
import { paragraphsToAdf } from './adf';
import type { JiraClient } from './jiraClient';

/**
 * Jira permission checks and write operations used by remediation actions.
 *
 * Every call goes through the injected JiraClient, which in production uses
 * `asUser()`: Jira performs the write AS the user who confirmed it, and
 * rejects it if they lack permission. The explicit permission check below is
 * an extra layer so the UI can hide actions the user cannot perform.
 *
 * Endpoints (Jira Cloud REST API v3) and scopes, checked against Atlassian's
 * published OpenAPI spec:
 *   GET  /rest/api/3/mypermissions                          read:jira-work
 *   GET  /rest/api/3/issue/createmeta/{project}/issuetypes  read:jira-work
 *   GET  /rest/api/3/issue/{key}                            read:jira-work
 *   GET  /rest/api/3/issue/{key}/comment/{id}               read:jira-work
 *   POST /rest/api/3/issue/{key}/comment                    write:jira-work
 *   POST /rest/api/3/issue                                  write:jira-work
 *   POST /rest/api/3/issueLink                              write:jira-work
 */

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
const NUMERIC_ID = /^\d{1,18}$/;

function assertIssueKey(key: string): void {
  if (!ISSUE_KEY.test(key)) {
    throw new AppError('INVALID_INPUT', 'Invalid issue key.');
  }
}

function assertNumericId(value: string, what: string): void {
  if (!NUMERIC_ID.test(value)) {
    throw new AppError('INVALID_INPUT', `Invalid ${what}.`);
  }
}

const id = z.union([z.string(), z.number()]).transform(String);

const myPermissionsSchema = z.object({
  permissions: z.record(z.string(), z.object({ havePermission: z.boolean() })),
});

const issueTypesSchema = z.object({
  issueTypes: z.array(z.object({ id, name: z.string(), subtask: z.boolean().optional() })).optional(),
  values: z.array(z.object({ id, name: z.string(), subtask: z.boolean().optional() })).optional(),
});

const createdCommentSchema = z.object({ id });
const createdIssueSchema = z.object({ id, key: z.string() });

const issueCheckSchema = z.object({
  key: z.string(),
  fields: z.object({
    summary: z.string().optional(),
    fixVersions: z.array(z.object({ id })).optional(),
    issuelinks: z
      .array(
        z.object({
          type: z.object({ name: z.string() }),
          inwardIssue: z.object({ key: z.string() }).optional(),
          outwardIssue: z.object({ key: z.string() }).optional(),
        })
      )
      .optional(),
  }),
});
export type IssueCheck = z.infer<typeof issueCheckSchema>;

export interface CreateIssueInput {
  projectId: string;
  issueTypeId: string;
  summary: string;
  paragraphs: string[];
  labels: string[];
  /** Release to set as Fix version; omitted if Jira rejects the field. */
  fixVersionId: string | null;
}

export class JiraActionsRepository {
  constructor(private readonly client: JiraClient) {}

  /** The current user's relevant permissions in a project. */
  async getMyPermissions(projectId: string): Promise<ActionPermissions> {
    assertNumericId(projectId, 'project id');
    const query = new URLSearchParams({ projectId, permissions: 'ADD_COMMENTS,CREATE_ISSUES,LINK_ISSUES' });
    const result = await this.client.get(route`/rest/api/3/mypermissions?${query}`, myPermissionsSchema);
    const has = (key: string): boolean => result.permissions[key]?.havePermission === true;
    return { addComments: has('ADD_COMMENTS'), createIssues: has('CREATE_ISSUES'), linkIssues: has('LINK_ISSUES') };
  }

  /** Picks the issue type for remediation work: Task, then Story, then any standard type. */
  async getRemediationIssueTypeId(projectId: string): Promise<string> {
    assertNumericId(projectId, 'project id');
    const result = await this.client.get(route`/rest/api/3/issue/createmeta/${projectId}/issuetypes`, issueTypesSchema);
    const types = (result.issueTypes ?? result.values ?? []).filter((type) => !type.subtask);
    const chosen = types.find((t) => t.name === 'Task') ?? types.find((t) => t.name === 'Story') ?? types[0];
    if (!chosen) {
      throw new AppError('UPSTREAM_ERROR', 'This project has no issue type ReleaseGuard can use to create work.');
    }
    return chosen.id;
  }

  /** Adds a plain-text comment and returns its id. */
  async addComment(issueKey: string, paragraphs: string[]): Promise<string> {
    assertIssueKey(issueKey);
    const created = await this.client.post(
      route`/rest/api/3/issue/${issueKey}/comment`,
      { body: paragraphsToAdf(paragraphs) },
      createdCommentSchema
    );
    return created.id;
  }

  /** Reads a comment back to verify it exists. */
  async commentExists(issueKey: string, commentId: string): Promise<boolean> {
    assertIssueKey(issueKey);
    assertNumericId(commentId, 'comment id');
    try {
      await this.client.get(route`/rest/api/3/issue/${issueKey}/comment/${commentId}`, createdCommentSchema);
      return true;
    } catch (error) {
      if (error instanceof AppError && error.code === 'NOT_FOUND') return false;
      throw error;
    }
  }

  /**
   * Creates an issue. If Jira rejects the request with HTTP 400 while a Fix
   * version was included (some projects hide that field on the create
   * screen), retries once without it and reports that via `fixVersionSet`.
   */
  async createIssue(input: CreateIssueInput): Promise<{ key: string; fixVersionSet: boolean }> {
    assertNumericId(input.projectId, 'project id');
    const fields = {
      project: { id: input.projectId },
      issuetype: { id: input.issueTypeId },
      summary: input.summary,
      description: paragraphsToAdf(input.paragraphs),
      labels: input.labels,
    };
    if (input.fixVersionId) {
      try {
        const created = await this.client.post(
          route`/rest/api/3/issue`,
          { fields: { ...fields, fixVersions: [{ id: input.fixVersionId }] } },
          createdIssueSchema
        );
        return { key: created.key, fixVersionSet: true };
      } catch (error) {
        if (!(error instanceof AppError && error.httpStatus === 400)) throw error;
      }
    }
    const created = await this.client.post(route`/rest/api/3/issue`, { fields }, createdIssueSchema);
    return { key: created.key, fixVersionSet: false };
  }

  /** Creates a "Relates" link between two issues. */
  async linkRelated(fromKey: string, toKey: string): Promise<void> {
    assertIssueKey(fromKey);
    assertIssueKey(toKey);
    await this.client.postNoContent(route`/rest/api/3/issueLink`, {
      type: { name: 'Relates' },
      inwardIssue: { key: toKey },
      outwardIssue: { key: fromKey },
    });
  }

  /** Reads an issue back (summary, fix versions, links) to verify a write. */
  async getIssueForCheck(issueKey: string): Promise<IssueCheck> {
    assertIssueKey(issueKey);
    const query = new URLSearchParams({ fields: 'summary,fixVersions,issuelinks' });
    return this.client.get(route`/rest/api/3/issue/${issueKey}?${query}`, issueCheckSchema);
  }
}

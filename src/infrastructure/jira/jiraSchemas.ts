import { z } from 'zod';

/**
 * zod schemas for the parts of Jira Cloud REST API v3 responses that
 * ReleaseGuard reads. Unknown fields are ignored (zod strips them), so Jira
 * adding fields never breaks the app; missing required fields are reported
 * as an "unexpected format" error instead of crashing later.
 *
 * Endpoints used:
 *   GET  /rest/api/3/project/{projectIdOrKey}
 *   GET  /rest/api/3/project/{projectIdOrKey}/version   (paginated)
 *   GET  /rest/api/3/version/{id}
 *   POST /rest/api/3/search/jql                          (token-paginated)
 *   GET  /rest/api/3/serverInfo                          (site base URL; no scope needed)
 */

// Jira returns ids as strings, but be tolerant of numbers.
const id = z.union([z.string(), z.number()]).transform(String);

export const projectSchema = z.object({
  id,
  key: z.string(),
  name: z.string(),
});

export const serverInfoSchema = z.object({
  baseUrl: z.string().url(),
});

export const versionSchema = z.object({
  id,
  projectId: id,
  name: z.string(),
  description: z.string().optional(),
  startDate: z.string().optional(),
  releaseDate: z.string().optional(),
  released: z.boolean().optional(),
  archived: z.boolean().optional(),
  overdue: z.boolean().optional(),
});
export type JiraVersion = z.infer<typeof versionSchema>;

export const versionPageSchema = z.object({
  values: z.array(versionSchema),
  isLast: z.boolean().optional(),
  startAt: z.number().optional(),
  maxResults: z.number().optional(),
  total: z.number().optional(),
});

const statusSchema = z.object({
  name: z.string(),
  statusCategory: z.object({ key: z.string() }).optional(),
});

const nameOnly = z.object({ name: z.string() });

/** Fields of an issue referenced from inside an issue link (Jira returns a subset). */
const linkedIssueFieldsSchema = z.object({
  summary: z.string().optional(),
  status: statusSchema.optional(),
  priority: nameOnly.nullable().optional(),
  issuetype: nameOnly.optional(),
});

const linkedIssueSchema = z.object({
  id,
  key: z.string(),
  fields: linkedIssueFieldsSchema.optional(),
});
export type JiraLinkedIssue = z.infer<typeof linkedIssueSchema>;

const issueLinkSchema = z.object({
  type: z.object({ name: z.string(), inward: z.string().optional(), outward: z.string().optional() }),
  inwardIssue: linkedIssueSchema.optional(),
  outwardIssue: linkedIssueSchema.optional(),
});

export const issueSchema = z.object({
  id,
  key: z.string(),
  fields: z.object({
    summary: z.string(),
    status: statusSchema,
    priority: nameOnly.nullable().optional(),
    issuetype: nameOnly.optional(),
    duedate: z.string().nullable().optional(),
    assignee: z.object({ accountId: z.string(), displayName: z.string() }).nullable().optional(),
    issuelinks: z.array(issueLinkSchema).optional(),
    labels: z.array(z.string()).optional(),
  }),
});
export type JiraIssue = z.infer<typeof issueSchema>;

export const searchPageSchema = z.object({
  issues: z.array(issueSchema),
  nextPageToken: z.string().nullable().optional(),
  isLast: z.boolean().optional(),
});

/** Fields requested from the search API: only what the engine needs. */
export const ISSUE_FIELDS = ['summary', 'status', 'priority', 'issuetype', 'duedate', 'assignee', 'issuelinks', 'labels'] as const;

import { z } from 'zod';
import type { DevelopmentInfo, LinkedPullRequest, PullRequestStatus } from '../../domain/model';
import { MAX_DEVELOPMENT_ISSUES } from '../../domain/riskRules';
import { logger } from '../logging/logger';

/**
 * Reads pull requests linked to Jira issues from Atlassian Teamwork Graph.
 *
 * Teamwork Graph is Atlassian's connected data layer. When a development tool
 * such as GitHub or Bitbucket is connected to the Jira site, pull requests
 * that mention an issue key are linked to that issue in the graph.
 *
 * API (Preview, verified against the site's GraphQL schema, Dec 2026):
 *   - `asUser().requestTeamworkGraph(query, variables, operationName)`.
 *   - Curated query `jiraWorkItemLinkedExternalPullRequests(id: <work item ARI>, first <= 25)`,
 *     returning `ExternalPullRequest { id displayId title status url }`.
 *   - Work item ARI: `ari:cloud:jira:<cloudId>:issue/<issueId>`.
 *   - Scopes: `read:graph:issue:jira` and `read:graph:pull-request:external`.
 *     A scope that is missing or withheld by an admin does NOT cause an
 *     error: the results are just empty. So "no pull requests" can also mean
 *     "not allowed to see them", and the UI says so.
 *
 * Several issues are queried in one request using GraphQL aliases
 * (`i0: jiraWorkItemLinked...(id: $i0)`, `i1: ...`), in small batches.
 *
 * This data source is optional. Every failure is turned into
 * `{ status: 'unavailable', reason }` instead of an exception, so the rest of
 * the release analysis always works.
 */

/** The parts of Forge's APIResponse we use (lets tests pass a fake). */
export interface GraphResponse {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}

export type TeamworkGraphRequestFn = (query: string, variables: Record<string, string>, operationName: string) => Promise<GraphResponse>;

export interface DevelopmentRepository {
  /** Linked pull requests for the given issues (normally the release's Done issues). */
  getLinkedPullRequests(issues: ReadonlyArray<{ id: string }>): Promise<DevelopmentInfo>;
}

/**
 * Tries Teamwork Graph first; if it is unavailable for any reason, asks the
 * fallback (Jira development information) instead. If both fail, the reasons
 * are combined so the UI can explain what happened.
 */
export function withFallback(primary: DevelopmentRepository, fallback: DevelopmentRepository): DevelopmentRepository {
  return {
    async getLinkedPullRequests(issues) {
      const first = await primary.getLinkedPullRequests(issues);
      if (first.status === 'available') {
        return first;
      }
      const second = await fallback.getLinkedPullRequests(issues);
      if (second.status === 'available') {
        return second.source === 'jira_development' ? { ...second, teamworkGraphReason: first.reason } : second;
      }
      return { status: 'unavailable', reason: `${first.reason} Jira development information was also unavailable: ${second.reason}` };
    },
  };
}

/** Used when development data cannot be read at all, e.g. no site id in the context. */
export function unavailableDevelopment(reason: string): DevelopmentRepository {
  return { getLinkedPullRequests: async () => ({ status: 'unavailable', reason }) };
}

const CLOUD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISSUE_ID = /^\d{1,18}$/;
/** Issues per GraphQL request. */
const BATCH_SIZE = 10;
/** Teamwork Graph's maximum page size for curated queries. */
const PAGE_SIZE = 25;
const OPERATION_NAME = 'releaseguard_linkedPullRequests';

const STATUSES: ReadonlyArray<PullRequestStatus> = ['OPEN', 'DRAFT', 'MERGED', 'DECLINED', 'UNKNOWN'];

// Response schema. Fields are nullable in the graph schema, so be tolerant.
const pullRequestNodeSchema = z.object({
  id: z.string(),
  displayId: z.union([z.string(), z.number()]).nullable().optional(),
  title: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
});
const connectionSchema = z
  .object({
    edges: z.array(z.object({ node: z.unknown() }).nullable()).nullable().optional(),
  })
  .nullable();
const responseSchema = z.object({
  data: z.record(z.string(), connectionSchema).nullable().optional(),
  errors: z.array(z.unknown()).optional(),
});

export class TeamworkGraphDevelopmentRepository implements DevelopmentRepository {
  constructor(
    private readonly request: TeamworkGraphRequestFn,
    private readonly cloudId: string
  ) {}

  async getLinkedPullRequests(issues: ReadonlyArray<{ id: string }>): Promise<DevelopmentInfo> {
    if (!CLOUD_ID.test(this.cloudId)) {
      return { status: 'unavailable', reason: 'The Jira site id was not available, so Teamwork Graph could not be queried.' };
    }
    const valid = issues.filter((issue) => ISSUE_ID.test(issue.id));
    const checked = valid.slice(0, MAX_DEVELOPMENT_ISSUES);
    const pullRequestsByIssueId: Record<string, LinkedPullRequest[]> = {};

    // Batches run one after another, not in parallel, to stay gentle on rate limits.
    for (let start = 0; start < checked.length; start += BATCH_SIZE) {
      const batch = checked.slice(start, start + BATCH_SIZE);
      const result = await this.queryBatch(batch);
      if (result.status === 'unavailable') {
        return result;
      }
      Object.assign(pullRequestsByIssueId, result.byIssueId);
    }

    return {
      status: 'available',
      source: 'teamwork_graph',
      pullRequestsByIssueId,
      checkedIssueCount: checked.length,
      truncated: valid.length > checked.length,
    };
  }

  private async queryBatch(
    batch: ReadonlyArray<{ id: string }>
  ): Promise<{ status: 'available'; byIssueId: Record<string, LinkedPullRequest[]> } | { status: 'unavailable'; reason: string }> {
    const variables: Record<string, string> = {};
    const fields: string[] = [];
    batch.forEach((issue, index) => {
      variables[`i${index}`] = `ari:cloud:jira:${this.cloudId}:issue/${issue.id}`;
      fields.push(
        `i${index}: jiraWorkItemLinkedExternalPullRequests(id: $i${index}, first: ${PAGE_SIZE}) {
          edges { node { ... on ExternalPullRequest { id displayId title status url } } }
        }`
      );
    });
    const declarations = batch.map((_, index) => `$i${index}: ID!`).join(', ');
    const query = `query ${OPERATION_NAME}(${declarations}) {\n${fields.join('\n')}\n}`;

    let response: GraphResponse;
    try {
      response = await this.request(query, variables, OPERATION_NAME);
    } catch (error) {
      logger.warn('teamwork_graph.request_failed', { errorName: error instanceof Error ? error.name : typeof error });
      return { status: 'unavailable', reason: 'Teamwork Graph could not be reached.' };
    }
    if (!response.ok) {
      logger.warn('teamwork_graph.http_error', { status: response.status });
      return { status: 'unavailable', reason: describeHttpError(response.status) };
    }

    let parsed: z.infer<typeof responseSchema>;
    try {
      parsed = responseSchema.parse(await response.json());
    } catch {
      logger.warn('teamwork_graph.invalid_response', {});
      return { status: 'unavailable', reason: 'Teamwork Graph returned data in an unexpected format.' };
    }
    // Any GraphQL error makes the batch unreliable, so the check is not
    // evaluated rather than reporting a partial (possibly misleading) result.
    if (parsed.errors && parsed.errors.length > 0) {
      logger.warn('teamwork_graph.graphql_errors', { count: parsed.errors.length, ...describeGraphQlError(parsed.errors[0]) });
      // The link exists but the pull request object came back null: Teamwork
      // Graph can see the relationship but this app may not read pull
      // requests (scope switched off by an admin, or not yet in effect).
      if (parsed.errors.every(isBlockedNodeError)) {
        return { status: 'unavailable', reason: PULL_REQUEST_ACCESS_REASON };
      }
      return { status: 'unavailable', reason: 'Teamwork Graph returned an error for this query.' };
    }

    const byIssueId: Record<string, LinkedPullRequest[]> = {};
    batch.forEach((issue, index) => {
      const edges = parsed.data?.[`i${index}`]?.edges ?? [];
      const pullRequests = edges.flatMap((edge) => {
        const node = pullRequestNodeSchema.safeParse(edge?.node);
        return node.success ? [toLinkedPullRequest(node.data)] : [];
      });
      if (pullRequests.length > 0) {
        byIssueId[issue.id] = pullRequests;
      }
    });
    return { status: 'available', byIssueId };
  }
}

function toLinkedPullRequest(node: z.infer<typeof pullRequestNodeSchema>): LinkedPullRequest {
  const status = (node.status ?? 'UNKNOWN').toUpperCase();
  return {
    id: node.id,
    displayId: node.displayId === null || node.displayId === undefined ? null : String(node.displayId),
    title: node.title?.trim() || 'Untitled pull request',
    status: STATUSES.includes(status as PullRequestStatus) ? (status as PullRequestStatus) : 'UNKNOWN',
    url: safeHttpsUrl(node.url),
  };
}

/** Only https links are kept, so a malformed or javascript: URL can never become a link in the UI. */
function safeHttpsUrl(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

export const PULL_REQUEST_ACCESS_REASON =
  'Pull requests are linked to some Done issues, but ReleaseGuard is not allowed to read them. ' +
  'In Atlassian Administration, open Connected apps → ReleaseGuard AI → Permissions and make sure ' +
  'pull request access (read:graph:pull-request:external) is turned on.';

/** A linked object that Teamwork Graph returned as null, i.e. could not be read by this app. */
function isBlockedNodeError(error: unknown): boolean {
  const parsed = z
    .object({ message: z.string().optional(), extensions: z.object({ classification: z.string().optional() }).optional() })
    .safeParse(error);
  return (
    parsed.success &&
    parsed.data.extensions?.classification === 'NullValueInNonNullableField' &&
    /\/edges\[\d+\]\/node/.test(parsed.data.message ?? '')
  );
}

/**
 * Diagnostic summary of a GraphQL error for the logs: the platform's error
 * classification and a truncated message. These come from the Teamwork Graph
 * gateway (e.g. "Field not found", "Missing scope"), not from Jira content.
 */
function describeGraphQlError(error: unknown): Record<string, string | number> {
  const parsed = z
    .object({
      message: z.string().optional(),
      extensions: z
        .object({
          classification: z.string().optional(),
          errorType: z.string().optional(),
          statusCode: z.number().optional(),
        })
        .partial()
        .optional(),
    })
    .safeParse(error);
  if (!parsed.success) {
    return {};
  }
  const { message, extensions } = parsed.data;
  const details: Record<string, string | number> = {};
  if (message) details.message = message.slice(0, 300);
  if (extensions?.classification) details.classification = extensions.classification;
  if (extensions?.errorType) details.errorType = extensions.errorType;
  if (extensions?.statusCode !== undefined) details.statusCode = extensions.statusCode;
  return details;
}

function describeHttpError(status: number): string {
  if (status === 401 || status === 403) {
    return 'ReleaseGuard is not allowed to read Teamwork Graph on this site. An organization admin must approve its Teamwork Graph access.';
  }
  if (status === 429) {
    return 'Teamwork Graph is rate-limiting requests. Try again in a minute.';
  }
  return `Teamwork Graph returned an error (HTTP ${status}).`;
}

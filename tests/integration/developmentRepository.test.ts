import { describe, expect, it, vi } from 'vitest';
import { MAX_DEVELOPMENT_ISSUES } from '../../src/domain/riskRules';
import { getCloudIdFromContext } from '../../src/resolvers/context';
import {
  PULL_REQUEST_ACCESS_REASON,
  TeamworkGraphDevelopmentRepository,
  type GraphResponse,
  type TeamworkGraphRequestFn,
} from '../../src/infrastructure/teamworkGraph/developmentRepository';

/**
 * TeamworkGraphDevelopmentRepository against a scriptable fake of
 * `asUser().requestTeamworkGraph`, using the response shape of the curated
 * `jiraWorkItemLinkedExternalPullRequests` query.
 */
const CLOUD_ID = '11111111-2222-3333-4444-555555555555';

interface Call {
  query: string;
  variables: Record<string, string>;
  operationName: string;
}

function graph(respond: (call: Call) => GraphResponse | Promise<GraphResponse>) {
  const calls: Call[] = [];
  const request: TeamworkGraphRequestFn = async (query, variables, operationName) => {
    const call = { query, variables, operationName };
    calls.push(call);
    return respond(call);
  };
  return { repo: new TeamworkGraphDevelopmentRepository(request, CLOUD_ID), calls };
}

const json = (body: unknown, status = 200): GraphResponse => ({ ok: status >= 200 && status < 300, status, json: async () => body });

/** Answers every alias with no pull requests, except those given. */
function answer(call: Call, byIssueId: Record<string, unknown[]> = {}): GraphResponse {
  const data: Record<string, unknown> = {};
  for (const [alias, ari] of Object.entries(call.variables)) {
    const issueId = ari.split('/').pop() ?? '';
    data[alias] = { edges: (byIssueId[issueId] ?? []).map((node) => ({ node })) };
  }
  return json({ data });
}

const issues = (count: number) => Array.from({ length: count }, (_, i) => ({ id: String(1000 + i) }));

describe('TeamworkGraphDevelopmentRepository', () => {
  it('queries work item ARIs with aliases and maps linked pull requests', async () => {
    const { repo, calls } = graph((call) =>
      answer(call, {
        '1000': [{ id: 'pr-1', displayId: 12, title: 'Fix login', status: 'OPEN', url: 'https://github.com/acme/app/pull/12' }],
        '1001': [{ id: 'pr-2', displayId: '#7', title: 'Docs', status: 'merged', url: 'https://github.com/acme/app/pull/7' }],
      })
    );

    const result = await repo.getLinkedPullRequests(issues(3));

    expect(calls).toHaveLength(1);
    expect(calls[0]?.operationName).toBe('releaseguard_linkedPullRequests');
    expect(calls[0]?.variables).toEqual({
      i0: `ari:cloud:jira:${CLOUD_ID}:issue/1000`,
      i1: `ari:cloud:jira:${CLOUD_ID}:issue/1001`,
      i2: `ari:cloud:jira:${CLOUD_ID}:issue/1002`,
    });
    expect(calls[0]?.query).toContain('i0: jiraWorkItemLinkedExternalPullRequests(id: $i0, first: 25)');
    expect(calls[0]?.query).toContain('... on ExternalPullRequest { id displayId title status url }');
    expect(result).toEqual({
      status: 'available',
      source: 'teamwork_graph',
      checkedIssueCount: 3,
      truncated: false,
      pullRequestsByIssueId: {
        '1000': [{ id: 'pr-1', displayId: '12', title: 'Fix login', status: 'OPEN', url: 'https://github.com/acme/app/pull/12' }],
        '1001': [{ id: 'pr-2', displayId: '#7', title: 'Docs', status: 'MERGED', url: 'https://github.com/acme/app/pull/7' }],
      },
    });
  });

  it('batches 10 issues per request, one request at a time', async () => {
    const { repo, calls } = graph((call) => answer(call));
    await repo.getLinkedPullRequests(issues(25));
    expect(calls.map((c) => Object.keys(c.variables).length)).toEqual([10, 10, 5]);
  });

  it(`checks at most ${MAX_DEVELOPMENT_ISSUES} issues and reports truncation`, async () => {
    const { repo, calls } = graph((call) => answer(call));
    const result = await repo.getLinkedPullRequests(issues(MAX_DEVELOPMENT_ISSUES + 5));
    expect(result).toMatchObject({ status: 'available', checkedIssueCount: MAX_DEVELOPMENT_ISSUES, truncated: true });
    expect(calls).toHaveLength(MAX_DEVELOPMENT_ISSUES / 10);
  });

  it('makes no request when there are no Done issues', async () => {
    const { repo, calls } = graph((call) => answer(call));
    expect(await repo.getLinkedPullRequests([])).toMatchObject({ status: 'available', checkedIssueCount: 0 });
    expect(calls).toHaveLength(0);
  });

  it('keeps only https links, normalises unknown statuses and fills missing titles', async () => {
    const { repo } = graph((call) =>
      answer(call, {
        '1000': [
          { id: 'a', title: 'x', status: 'OPEN', url: 'javascript:alert(1)' },
          { id: 'b', title: null, status: 'SUPERSEDED', url: 'http://insecure.example/pr/1' },
          { id: 'c', status: null, url: 'not a url' },
        ],
      })
    );
    const result = await repo.getLinkedPullRequests(issues(1));
    expect(result.status === 'available' && result.source === 'teamwork_graph' && result.pullRequestsByIssueId['1000']).toEqual([
      { id: 'a', displayId: null, title: 'x', status: 'OPEN', url: null },
      { id: 'b', displayId: null, title: 'Untitled pull request', status: 'UNKNOWN', url: null },
      { id: 'c', displayId: null, title: 'Untitled pull request', status: 'UNKNOWN', url: null },
    ]);
  });

  it('skips malformed nodes and null connections', async () => {
    const { repo } = graph(() => json({ data: { i0: null, i1: { edges: [null, { node: { title: 'no id' } }] } } }));
    const result = await repo.getLinkedPullRequests(issues(2));
    expect(result).toMatchObject({ status: 'available', pullRequestsByIssueId: {} });
  });

  it('never queries Teamwork Graph with a malformed site id or issue id', async () => {
    const calls: unknown[] = [];
    const repo = new TeamworkGraphDevelopmentRepository(async () => {
      calls.push(1);
      return json({ data: {} });
    }, 'not-a-cloud-id');
    expect(await repo.getLinkedPullRequests(issues(1))).toMatchObject({ status: 'unavailable' });

    const valid = graph((call) => answer(call));
    await valid.repo.getLinkedPullRequests([{ id: '1000' }, { id: '1) { evil }' }]);
    expect(calls).toHaveLength(0);
    expect(Object.values(valid.calls[0]?.variables ?? {})).toEqual([`ari:cloud:jira:${CLOUD_ID}:issue/1000`]);
  });

  describe('failures become "unavailable" (never an exception)', () => {
    it.each([
      [403, 'organization admin must approve'],
      [401, 'organization admin must approve'],
      [429, 'rate-limiting'],
      [500, 'HTTP 500'],
    ])('HTTP %i', async (status, message) => {
      const { repo } = graph(() => json({}, status));
      const result = await repo.getLinkedPullRequests(issues(1));
      expect(result).toMatchObject({ status: 'unavailable', reason: expect.stringContaining(message) });
    });

    it('GraphQL errors, even alongside partial data', async () => {
      const { repo } = graph(() => json({ data: { i0: { edges: [] } }, errors: [{ message: 'Field not found' }] }));
      expect(await repo.getLinkedPullRequests(issues(1))).toMatchObject({ status: 'unavailable', reason: expect.stringContaining('returned an error') });
    });

    it('a linked pull request that this app may not read (null node) explains the admin setting', async () => {
      const { repo } = graph(() =>
        json({
          data: null,
          errors: [
            {
              message: "The field at path '/i0/edges[0]/node' was declared as a non null type, but the code involved in retrieving data has wrongly returned a null value.",
              extensions: { classification: 'NullValueInNonNullableField' },
            },
          ],
        })
      );
      expect(await repo.getLinkedPullRequests(issues(1))).toEqual({ status: 'unavailable', reason: PULL_REQUEST_ACCESS_REASON });
    });

    it('detects a blocked node from the GraphQL error path, and logs only classification and path', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const { repo } = graph(() =>
        json({
          data: null,
          errors: [{ message: 'Secret-ish free text about RD-6', path: ['i0', 'edges', 0, 'node'], extensions: { classification: 'NullValueInNonNullableField' } }],
        })
      );
      expect(await repo.getLinkedPullRequests(issues(1))).toEqual({ status: 'unavailable', reason: PULL_REQUEST_ACCESS_REASON });
      const logged = warn.mock.calls.map((args) => String(args[0])).join('\n');
      expect(logged).toContain('"classification":"NullValueInNonNullableField"');
      expect(logged).toContain('"path":"i0/edges/0/node"');
      expect(logged).not.toContain('free text');
      warn.mockRestore();
    });

    it('an unexpected response shape', async () => {
      const { repo } = graph(() => json({ data: 'nope' }));
      expect(await repo.getLinkedPullRequests(issues(1))).toMatchObject({ status: 'unavailable', reason: expect.stringContaining('unexpected format') });
    });

    it('a network failure', async () => {
      const { repo } = graph(() => Promise.reject(new Error('socket hang up')));
      expect(await repo.getLinkedPullRequests(issues(1))).toMatchObject({ status: 'unavailable', reason: 'Teamwork Graph could not be reached.' });
    });

    it('a failure in a later batch discards earlier batches (no partial results)', async () => {
      let n = 0;
      const { repo } = graph((call) => (++n === 2 ? json({}, 503) : answer(call)));
      expect(await repo.getLinkedPullRequests(issues(15))).toMatchObject({ status: 'unavailable' });
    });
  });
});

describe('getCloudIdFromContext', () => {
  it('reads cloudId, or the site id from installContext', () => {
    expect(getCloudIdFromContext({ cloudId: CLOUD_ID })).toBe(CLOUD_ID);
    expect(getCloudIdFromContext({ installContext: `ari:cloud:jira::site/${CLOUD_ID}` })).toBe(CLOUD_ID);
  });

  it('returns null for missing or malformed values', () => {
    expect(getCloudIdFromContext(undefined)).toBeNull();
    expect(getCloudIdFromContext({})).toBeNull();
    expect(getCloudIdFromContext({ cloudId: 'abc' })).toBeNull();
    expect(getCloudIdFromContext({ installContext: 'ari:cloud:jira::site/../../x' })).toBeNull();
  });
});

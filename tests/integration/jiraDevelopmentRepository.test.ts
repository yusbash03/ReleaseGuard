import { describe, expect, it } from 'vitest';
import type { DevelopmentInfo } from '../../src/domain/model';
import { JiraClient } from '../../src/infrastructure/jira/jiraClient';
import { JiraDevelopmentRepository } from '../../src/infrastructure/jira/jiraDevelopmentRepository';
import { EMPTY_TEAMWORK_GRAPH_REASON, withFallback, type DevelopmentRepository } from '../../src/infrastructure/teamworkGraph/developmentRepository';
import { fakeJira, type FakeCall } from '../fixtures/fakeJira';

function repoWith(handler: (call: FakeCall) => { status: number; body?: unknown }) {
  const fake = fakeJira(handler);
  return { repo: new JiraDevelopmentRepository(new JiraClient(fake.request, { sleep: async () => undefined, maxRetries: 0 })), calls: fake.calls };
}

describe('JiraDevelopmentRepository (fallback)', () => {
  it('asks Jira which of the given issues have an open pull request', async () => {
    const { repo, calls } = repoWith(() => ({ status: 200, body: { issues: [{ id: '66405' }] } }));

    const result = await repo.getLinkedPullRequests([{ id: '66405' }, { id: '66406' }]);

    expect(calls[0]).toMatchObject({ method: 'POST', path: '/rest/api/3/search/jql' });
    expect((calls[0]?.body as { jql: string }).jql).toBe('issue in (66405,66406) AND development[pullrequests].open > 0');
    expect(result).toEqual({
      status: 'available',
      source: 'jira_development',
      issueIdsWithOpenPullRequests: ['66405'],
      checkedIssueCount: 2,
      truncated: false,
      teamworkGraphReason: '',
    });
  });

  it('never puts a non-numeric id into JQL, and skips the call when nothing is left', async () => {
    const { repo, calls } = repoWith(() => ({ status: 200, body: { issues: [] } }));
    const result = await repo.getLinkedPullRequests([{ id: '1) OR project = X' }]);
    expect(calls).toHaveLength(0);
    expect(result).toMatchObject({ status: 'available', checkedIssueCount: 0, issueIdsWithOpenPullRequests: [] });
  });

  it('caps the ids at 100 and reports truncation', async () => {
    const { repo, calls } = repoWith(() => ({ status: 200, body: { issues: [] } }));
    const result = await repo.getLinkedPullRequests(Array.from({ length: 105 }, (_, i) => ({ id: String(i + 1) })));
    expect((calls[0]?.body as { jql: string }).jql.match(/\d+/g)?.length).toBe(100 + 1); // 100 ids + the "0" in "> 0"
    expect(result).toMatchObject({ checkedIssueCount: 100, truncated: true });
  });

  it('reports Jira errors (e.g. no development tool, JQL rejected) as unavailable', async () => {
    const { repo } = repoWith(() => ({ status: 400, body: { errorMessages: ['Field development does not exist'] } }));
    expect(await repo.getLinkedPullRequests([{ id: '1' }])).toMatchObject({ status: 'unavailable', reason: expect.stringContaining('development information') });
  });
});

describe('withFallback', () => {
  const fixed = (info: DevelopmentInfo): DevelopmentRepository & { calls: number } => {
    const repo = {
      calls: 0,
      getLinkedPullRequests: async () => {
        repo.calls += 1;
        return info;
      },
    };
    return repo;
  };
  const twgOk: DevelopmentInfo = {
    status: 'available',
    source: 'teamwork_graph',
    pullRequestsByIssueId: { '1': [{ id: 'pr', displayId: '3', title: 'Fix', status: 'OPEN', url: null }] },
    checkedIssueCount: 1,
    truncated: false,
  };
  const jiraOk: DevelopmentInfo = { status: 'available', source: 'jira_development', issueIdsWithOpenPullRequests: ['1'], checkedIssueCount: 1, truncated: false, teamworkGraphReason: '' };

  it('uses Teamwork Graph when it works, without calling the fallback', async () => {
    const primary = fixed(twgOk);
    const fallback = fixed(jiraOk);
    expect(await withFallback(primary, fallback).getLinkedPullRequests([{ id: '1' }])).toBe(twgOk);
    expect(fallback.calls).toBe(0);
  });

  it('falls back to Jira and records why Teamwork Graph was not used', async () => {
    const result = await withFallback(fixed({ status: 'unavailable', reason: 'TWG down.' }), fixed(jiraOk)).getLinkedPullRequests([{ id: '1' }]);
    expect(result).toEqual({ ...jiraOk, teamworkGraphReason: 'TWG down.' });
  });

  describe('when Teamwork Graph returns no pull requests (possibly restricted access)', () => {
    const twgEmpty: DevelopmentInfo = { status: 'available', source: 'teamwork_graph', pullRequestsByIssueId: {}, checkedIssueCount: 1, truncated: false };

    it('uses Jira if Jira sees open pull requests, explaining why', async () => {
      const result = await withFallback(fixed(twgEmpty), fixed(jiraOk)).getLinkedPullRequests([{ id: '1' }]);
      expect(result).toEqual({ ...jiraOk, teamworkGraphReason: EMPTY_TEAMWORK_GRAPH_REASON });
    });

    it('keeps the Teamwork Graph result if Jira sees none either, or fails', async () => {
      const jiraNone: DevelopmentInfo = { ...jiraOk, issueIdsWithOpenPullRequests: [] } as DevelopmentInfo;
      expect(await withFallback(fixed(twgEmpty), fixed(jiraNone)).getLinkedPullRequests([{ id: '1' }])).toBe(twgEmpty);
      expect(await withFallback(fixed(twgEmpty), fixed({ status: 'unavailable', reason: 'x' })).getLinkedPullRequests([{ id: '1' }])).toBe(twgEmpty);
    });

    it('does not ask Jira when Teamwork Graph found pull requests, or checked no issues', async () => {
      const fallback = fixed(jiraOk);
      const withPrs: DevelopmentInfo = {
        ...twgEmpty,
        pullRequestsByIssueId: { '1': [{ id: 'p', displayId: '1', title: 't', status: 'MERGED', url: null }] },
      } as DevelopmentInfo;
      await withFallback(fixed(withPrs), fallback).getLinkedPullRequests([{ id: '1' }]);
      await withFallback(fixed({ ...twgEmpty, checkedIssueCount: 0 } as DevelopmentInfo), fallback).getLinkedPullRequests([]);
      expect(fallback.calls).toBe(0);
    });
  });

  it('combines both reasons when both sources fail', async () => {
    const result = await withFallback(fixed({ status: 'unavailable', reason: 'TWG down.' }), fixed({ status: 'unavailable', reason: 'Jira down.' })).getLinkedPullRequests([
      { id: '1' },
    ]);
    expect(result).toEqual({ status: 'unavailable', reason: 'TWG down. Jira development information was also unavailable: Jira down.' });
  });
});

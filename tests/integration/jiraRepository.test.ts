import { describe, expect, it } from 'vitest';
import { JiraClient } from '../../src/infrastructure/jira/jiraClient';
import { JiraRepository } from '../../src/infrastructure/jira/jiraRepository';
import { fakeJira, jiraIssue } from '../fixtures/fakeJira';

const noSleep = async (): Promise<void> => undefined;

function repoWith(handler: Parameters<typeof fakeJira>[0], maxRetries = 2) {
  const fake = fakeJira(handler);
  const repo = new JiraRepository(new JiraClient(fake.request, { sleep: noSleep, maxRetries }));
  return { repo, calls: fake.calls };
}

describe('JiraRepository: successful responses', () => {
  it('maps a project', async () => {
    const { repo, calls } = repoWith(() => ({ status: 200, body: { id: '10000', key: 'RG', name: 'Demo', extra: 'ignored' } }));
    await expect(repo.getProject('10000')).resolves.toEqual({ id: '10000', key: 'RG', name: 'Demo' });
    expect(calls[0]?.path).toBe('/rest/api/3/project/10000');
  });

  it('maps version status flags to released / archived / unreleased', async () => {
    const { repo } = repoWith(() => ({
      status: 200,
      body: {
        isLast: true,
        values: [
          { id: '1', projectId: 10000, name: 'a', released: false, archived: false, releaseDate: '2026-12-20' },
          { id: '2', projectId: 10000, name: 'b', released: true },
          { id: '3', projectId: 10000, name: 'c', released: true, archived: true },
        ],
      },
    }));
    const versions = await repo.listVersions('10000');
    expect(versions.map((v) => [v.name, v.status, v.projectId])).toEqual([
      ['a', 'unreleased', '10000'],
      ['b', 'released', '10000'],
      ['c', 'archived', '10000'],
    ]);
  });

  it('extracts only "is blocked by" links, ignoring outward and non-blocking links', async () => {
    const linked = (key: string, cat: string) => ({ id: '9', key, fields: { summary: key, status: { name: 's', statusCategory: { key: cat } } } });
    const { repo } = repoWith(() => ({
      status: 200,
      body: {
        issues: [
          jiraIssue('RG-1', {
            issuelinks: [
              { type: { name: 'Blocks' }, inwardIssue: linked('RG-2', 'new') }, // RG-2 blocks RG-1
              { type: { name: 'Blocks' }, outwardIssue: linked('RG-3', 'new') }, // RG-1 blocks RG-3
              { type: { name: 'Relates' }, inwardIssue: linked('RG-4', 'new') }, // not a dependency
            ],
          }),
        ],
      },
    }));
    const { issues } = await repo.searchReleaseIssues('10000', '10100', 500);
    expect(issues[0]?.blockedBy.map((l) => l.blocker.key)).toEqual(['RG-2']);
    expect(issues[0]?.labels).toEqual([]);
  });

  it('reads issue labels and requests the labels field', async () => {
    const { repo, calls } = repoWith(() => ({ status: 200, body: { issues: [jiraIssue('RG-7', { labels: ['releaseguard'] })] } }));
    const { issues } = await repo.searchReleaseIssues('10000', '10100', 500);
    expect(issues[0]?.labels).toEqual(['releaseguard']);
    expect((calls[0]?.body as { fields: string[] }).fields).toContain('labels');
  });
});

describe('JiraRepository: pagination', () => {
  it('follows offset pagination for versions until isLast', async () => {
    const { repo, calls } = repoWith(({ path }) => {
      const startAt = new URL(`https://x${path}`).searchParams.get('startAt');
      return startAt === '0'
        ? { status: 200, body: { isLast: false, values: [{ id: '1', projectId: '10000', name: 'v1' }, { id: '2', projectId: '10000', name: 'v2' }] } }
        : { status: 200, body: { isLast: true, values: [{ id: '3', projectId: '10000', name: 'v3' }] } };
    });
    const versions = await repo.listVersions('10000');
    expect(versions.map((v) => v.id)).toEqual(['1', '2', '3']);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.path).toContain('startAt=2');
  });

  it('follows nextPageToken pagination for issues and sends a safe JQL query', async () => {
    const { repo, calls } = repoWith(({ body }) => {
      const token = (body as { nextPageToken?: string }).nextPageToken;
      return token === 'page-2'
        ? { status: 200, body: { issues: [jiraIssue('RG-3')], isLast: true } }
        : { status: 200, body: { issues: [jiraIssue('RG-1'), jiraIssue('RG-2')], nextPageToken: 'page-2', isLast: false } };
    });
    const { issues, truncated } = await repo.searchReleaseIssues('10000', '10100', 500);
    expect(issues.map((i) => i.key)).toEqual(['RG-1', 'RG-2', 'RG-3']);
    expect(truncated).toBe(false);
    expect(calls[0]?.body).toMatchObject({ jql: 'project = 10000 AND fixVersion = 10100 ORDER BY key ASC' });
  });

  it('stops at the issue limit and reports truncation', async () => {
    const { repo } = repoWith(() => ({ status: 200, body: { issues: [jiraIssue('RG-1'), jiraIssue('RG-2')], nextPageToken: 'more', isLast: false } }));
    const { issues, truncated } = await repo.searchReleaseIssues('10000', '10100', 2);
    expect(issues).toHaveLength(2);
    expect(truncated).toBe(true);
  });

  it('rejects non-numeric ids before calling Jira (no JQL injection)', async () => {
    const { repo, calls } = repoWith(() => ({ status: 200, body: { issues: [] } }));
    await expect(repo.searchReleaseIssues('10000', '1 OR 1=1', 10)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(calls).toHaveLength(0);
  });
});

describe('JiraRepository: failures', () => {
  it('retries after HTTP 429 and then succeeds', async () => {
    let attempts = 0;
    const { repo } = repoWith(() => {
      attempts += 1;
      return attempts === 1
        ? { status: 429, headers: { 'Retry-After': '1' } }
        : { status: 200, body: { id: '10000', key: 'RG', name: 'Demo' } };
    });
    await expect(repo.getProject('10000')).resolves.toMatchObject({ key: 'RG' });
    expect(attempts).toBe(2);
  });

  it('gives up with RATE_LIMITED after the retry budget is spent', async () => {
    const { repo, calls } = repoWith(() => ({ status: 429 }), 2);
    await expect(repo.getProject('10000')).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    expect(calls).toHaveLength(3);
  });

  it.each([
    [401, 'PERMISSION_DENIED'],
    [403, 'PERMISSION_DENIED'],
    [404, 'NOT_FOUND'],
    [500, 'UPSTREAM_ERROR'],
  ])('maps HTTP %i to %s', async (status, code) => {
    const { repo } = repoWith(() => ({ status }));
    await expect(repo.getVersion('10100')).rejects.toMatchObject({ code });
  });

  it('reports an unexpected response shape instead of crashing later', async () => {
    const { repo } = repoWith(() => ({ status: 200, body: { unexpected: true } }));
    await expect(repo.getProject('10000')).rejects.toMatchObject({ code: 'UPSTREAM_ERROR' });
  });

  it('reports network failures as UPSTREAM_ERROR', async () => {
    const repo = new JiraRepository(new JiraClient(async () => { throw new Error('socket hang up'); }, { sleep: noSleep }));
    await expect(repo.getProject('10000')).rejects.toMatchObject({ code: 'UPSTREAM_ERROR' });
  });
});

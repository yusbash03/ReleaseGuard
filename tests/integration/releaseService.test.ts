import { describe, expect, it } from 'vitest';
import { ReleaseService } from '../../src/application/releaseService';
import { JiraClient } from '../../src/infrastructure/jira/jiraClient';
import { JiraRepository } from '../../src/infrastructure/jira/jiraRepository';
import { KvsAnalysisHistoryRepository, MAX_HISTORY_ENTRIES, type KeyValueStore } from '../../src/infrastructure/storage/analysisHistoryRepository';
import { NOW } from '../fixtures/builders';
import { fakeJira, jiraIssue, type FakeCall } from '../fixtures/fakeJira';

/** In-memory key-value store standing in for Forge KVS. */
function memoryStore(): KeyValueStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async <T>(key: string) => data.get(key) as T | undefined,
    set: async <T>(key: string, value: T) => {
      data.set(key, structuredClone(value));
    },
  };
}

/** A small realistic Jira: project 10000 with release 10100 (and release 20200 in another project). */
function standardJira({ path, method }: FakeCall): { status: number; body?: unknown } {
  if (path === '/rest/api/3/project/10000') return { status: 200, body: { id: '10000', key: 'RG', name: 'Demo' } };
  if (path === '/rest/api/3/version/10100') return { status: 200, body: { id: '10100', projectId: 10000, name: 'v1.0', released: false } };
  if (path === '/rest/api/3/version/20200') return { status: 200, body: { id: '20200', projectId: 20000, name: 'other', released: false } };
  if (method === 'POST' && path === '/rest/api/3/search/jql') {
    return {
      status: 200,
      body: {
        isLast: true,
        issues: [
          jiraIssue('RG-1', { priority: { name: 'Highest' } }),
          jiraIssue('RG-2', { status: { name: 'Done', statusCategory: { key: 'done' } }, priority: { name: 'Highest' } }),
        ],
      },
    };
  }
  return { status: 404 };
}

function serviceWith(store: KeyValueStore = memoryStore(), handler = standardJira) {
  const fake = fakeJira(handler);
  const service = new ReleaseService({
    jira: new JiraRepository(new JiraClient(fake.request, { sleep: async () => undefined })),
    history: new KvsAnalysisHistoryRepository(store),
    now: () => NOW,
  });
  return { service, calls: fake.calls };
}

describe('ReleaseService.analyzeRelease', () => {
  it('analyses real (fake-Jira) data end to end and stores a content-free history entry', async () => {
    const store = memoryStore();
    const { service } = serviceWith(store);

    const analysis = await service.analyzeRelease('10000', '10100');

    expect(analysis.riskScore).toBe(25); // RG-1 critical; RG-2 is done and ignored
    expect(analysis.findings.map((f) => f.id)).toEqual(['critical_unresolved_issue:RG-1']);
    expect(analysis.previous).toBeNull();
    expect(analysis.warnings).toEqual([]);

    const stored = store.data.get('analysis-history:10000:10100');
    expect(stored).toHaveLength(1);
    // Privacy: no issue summaries or keys are persisted.
    expect(JSON.stringify(stored)).not.toContain('Summary of');
    expect(JSON.stringify(stored)).not.toContain('RG-1');
  });

  it('returns the previous analysis on the next run, for change tracking', async () => {
    const { service } = serviceWith();
    await service.analyzeRelease('10000', '10100');
    const second = await service.analyzeRelease('10000', '10100');
    expect(second.previous).toMatchObject({ riskScore: 25, releaseId: '10100' });
  });

  it('keeps at most MAX_HISTORY_ENTRIES entries', async () => {
    const store = memoryStore();
    const { service } = serviceWith(store);
    for (let i = 0; i < MAX_HISTORY_ENTRIES + 3; i += 1) {
      await service.analyzeRelease('10000', '10100');
    }
    expect(store.data.get('analysis-history:10000:10100')).toHaveLength(MAX_HISTORY_ENTRIES);
  });

  it('still returns the analysis, with a warning, when storage fails', async () => {
    const brokenStore: KeyValueStore = {
      get: async () => {
        throw new Error('kvs down');
      },
      set: async () => undefined,
    };
    const { service } = serviceWith(brokenStore);
    const analysis = await service.analyzeRelease('10000', '10100');
    expect(analysis.riskScore).toBe(25);
    expect(analysis.warnings).toHaveLength(1);
  });

  it('refuses to analyse a release that belongs to a different project', async () => {
    const { service, calls } = serviceWith();
    await expect(service.analyzeRelease('10000', '20200')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(calls.some((c) => c.path === '/rest/api/3/search/jql')).toBe(false);
  });

  it('surfaces a Jira permission failure instead of returning an empty analysis', async () => {
    const { service } = serviceWith(memoryStore(), (call) => (call.path.startsWith('/rest/api/3/project') ? { status: 403 } : standardJira(call)));
    await expect(service.analyzeRelease('10000', '10100')).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  });
});

describe('ReleaseService history isolation', () => {
  it('keeps history separate per project and release key', async () => {
    const store = memoryStore();
    store.data.set('analysis-history:99999:10100', [{ releaseId: '10100', riskScore: 99 }]);
    const { service } = serviceWith(store);
    await expect(service.getAnalysisHistory('10000', '10100')).resolves.toEqual([]);
  });

  it('will not reveal stored history for a release outside the current project', async () => {
    const { service } = serviceWith();
    await expect(service.getAnalysisHistory('10000', '20200')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('ReleaseService.listReleases', () => {
  it('orders unreleased (soonest first), then released (latest first), then archived', async () => {
    const { service } = serviceWith(memoryStore(), () => ({
      status: 200,
      body: {
        isLast: true,
        values: [
          { id: '1', projectId: '10000', name: 'old', released: true, releaseDate: '2026-01-01' },
          { id: '2', projectId: '10000', name: 'later', released: false, releaseDate: '2027-02-01' },
          { id: '3', projectId: '10000', name: 'arch', released: true, archived: true },
          { id: '4', projectId: '10000', name: 'soon', released: false, releaseDate: '2026-12-20' },
          { id: '5', projectId: '10000', name: 'recent', released: true, releaseDate: '2026-11-01' },
          { id: '6', projectId: '10000', name: 'undated', released: false },
        ],
      },
    }));
    const releases = await service.listReleases('10000');
    expect(releases.map((r) => r.name)).toEqual(['soon', 'later', 'undated', 'recent', 'old', 'arch']);
  });
});

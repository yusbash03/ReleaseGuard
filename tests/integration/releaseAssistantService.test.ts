import { unavailableDevelopment } from '../../src/infrastructure/teamworkGraph/developmentRepository';
import { describe, expect, it } from 'vitest';
import { MAX_AGENT_FINDINGS, ReleaseAssistantService } from '../../src/application/releaseAssistantService';
import { ReleaseService } from '../../src/application/releaseService';
import { JiraClient } from '../../src/infrastructure/jira/jiraClient';
import { JiraRepository } from '../../src/infrastructure/jira/jiraRepository';
import { KvsAnalysisHistoryRepository } from '../../src/infrastructure/storage/analysisHistoryRepository';
import { AppError } from '../../src/shared/errors';
import { NOW } from '../fixtures/builders';
import { fakeJira, jiraIssue, type FakeCall } from '../fixtures/fakeJira';
import { memoryStore } from '../fixtures/memoryStore';

/**
 * The Rovo agent's service, end to end against a fake Jira: project RG
 * (id 10000) with releases v0.9 (released), v1.0 (next) and v2.0.
 */
const VERSIONS = [
  { id: '10090', projectId: 10000, name: 'v0.9', released: true, releaseDate: '2026-11-01' },
  { id: '10100', projectId: 10000, name: 'v1.0', released: false, releaseDate: '2026-12-20' },
  { id: '10200', projectId: 10000, name: 'v2.0', released: false, releaseDate: '2027-02-01' },
];

interface Options {
  issues?: unknown[];
  serverInfo?: { status: number; body?: unknown };
}

function jiraHandler({ issues = [jiraIssue('RG-1', { priority: { name: 'Highest' } })], serverInfo }: Options = {}) {
  return ({ path, method }: FakeCall): { status: number; body?: unknown } => {
    if (path === '/rest/api/3/project/RG' || path === '/rest/api/3/project/10000') {
      return { status: 200, body: { id: '10000', key: 'RG', name: 'Demo' } };
    }
    if (path === '/rest/api/3/project/NOPE') return { status: 404 };
    if (path === '/rest/api/3/project/SECRET') return { status: 403 };
    if (path.startsWith('/rest/api/3/project/10000/version?')) return { status: 200, body: { isLast: true, values: VERSIONS } };
    const version = VERSIONS.find((v) => path === `/rest/api/3/version/${v.id}`);
    if (version) return { status: 200, body: version };
    if (path === '/rest/api/3/serverInfo') return serverInfo ?? { status: 200, body: { baseUrl: 'https://example.atlassian.net/' } };
    if (method === 'POST' && path === '/rest/api/3/search/jql') return { status: 200, body: { isLast: true, issues } };
    return { status: 404 };
  };
}

function serviceWith(options: Options = {}) {
  const fake = fakeJira(jiraHandler(options));
  const store = memoryStore();
  const jira = new JiraRepository(new JiraClient(fake.request, { sleep: async () => undefined }));
  const releases = new ReleaseService({ jira, history: new KvsAnalysisHistoryRepository(store), development: unavailableDevelopment('Not configured in this test.'), now: () => NOW });
  return { service: new ReleaseAssistantService({ releases, jira }), calls: fake.calls, store };
}

describe('ReleaseAssistantService.getReleaseRisk', () => {
  it('analyses the next unreleased release when no name is given, with absolute evidence links', async () => {
    const { service, calls } = serviceWith();

    const risk = await service.getReleaseRisk('RG', undefined);

    expect(risk.release.name).toBe('v1.0');
    expect(risk.riskScore).toBe(25);
    expect(risk.riskClassification).toBe('moderate');
    expect(risk.topFindings).toEqual([
      expect.objectContaining({ issueKey: 'RG-1', severity: 'critical', issueUrl: 'https://example.atlassian.net/browse/RG-1' }),
    ]);
    // Checks that ReleaseGuard cannot run are reported, never presented as passed.
    expect(risk.notEvaluatedChecks.length).toBeGreaterThan(0);
    // The search was scoped to the chosen release.
    const search = calls.find((c) => c.path === '/rest/api/3/search/jql');
    expect(JSON.stringify(search?.body)).toContain('10100');
  });

  it('is read-only: a chat analysis writes no history', async () => {
    const { service, store } = serviceWith();
    await service.getReleaseRisk('RG', 'v1.0');
    expect(store.data.size).toBe(0);
  });

  it('matches release names case-insensitively and accepts lowercase project keys', async () => {
    const { service, calls } = serviceWith();
    const risk = await service.getReleaseRisk('rg', 'V2.0');
    expect(risk.release.name).toBe('v2.0');
    expect(calls[0]?.path).toBe('/rest/api/3/project/RG');
  });

  it('lists the available releases when the name does not match, instead of guessing', async () => {
    const { service } = serviceWith();
    await expect(service.getReleaseRisk('RG', 'v1')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: expect.stringContaining('Available releases: v1.0, v2.0, v0.9'),
    });
  });

  it('rejects malformed project keys before calling Jira', async () => {
    for (const bad of ['../10000', 'RG/version', 'R G', 'RG?x=1', '']) {
      const { service, calls } = serviceWith();
      await expect(service.getReleaseRisk(bad, undefined)).rejects.toMatchObject({ code: 'INVALID_INPUT' });
      expect(calls).toHaveLength(0);
    }
  });

  it("passes on Jira's permission decisions (asUser): unknown or forbidden projects fail safely", async () => {
    const { service } = serviceWith();
    await expect(service.getReleaseRisk('NOPE', undefined)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.getReleaseRisk('SECRET', undefined)).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  });

  it('falls back to relative links, with a note, when the site URL cannot be read', async () => {
    const { service } = serviceWith({ serverInfo: { status: 503 } });
    const risk = await service.getReleaseRisk('RG', 'v1.0');
    expect(risk.topFindings[0]?.issueUrl).toBe('/browse/RG-1');
    expect(risk.notes.join(' ')).toContain('site URL could not be read');
  });

  it('returns at most MAX_AGENT_FINDINGS findings, highest points first, and says so', async () => {
    const issues = Array.from({ length: MAX_AGENT_FINDINGS + 2 }, (_, i) =>
      // Even issues: critical (25 points). Odd issues: high (15 points).
      jiraIssue(`RG-${i + 1}`, { priority: { name: i % 2 === 0 ? 'Highest' : 'High' } })
    );
    const { service } = serviceWith({ issues });
    const risk = await service.getReleaseRisk('RG', 'v1.0');

    expect(risk.topFindings).toHaveLength(MAX_AGENT_FINDINGS);
    expect(risk.findingCounts.total).toBe(MAX_AGENT_FINDINGS + 2);
    const points = risk.topFindings.map((f) => f.riskPoints);
    expect(points).toEqual([...points].sort((a, b) => b - a));
    expect(risk.notes.join(' ')).toContain(`Only the top ${MAX_AGENT_FINDINGS}`);
  });

  it('reports a project with no unreleased releases clearly', async () => {
    const fake = fakeJira(({ path }) => {
      if (path === '/rest/api/3/project/RG') return { status: 200, body: { id: '10000', key: 'RG', name: 'Demo' } };
      if (path.startsWith('/rest/api/3/project/10000/version?')) return { status: 200, body: { isLast: true, values: [] } };
      return { status: 404 };
    });
    const jira = new JiraRepository(new JiraClient(fake.request, { sleep: async () => undefined }));
    const releases = new ReleaseService({ jira, history: new KvsAnalysisHistoryRepository(memoryStore()), development: unavailableDevelopment("n/a"), now: () => NOW });
    const error = await new ReleaseAssistantService({ releases, jira }).getReleaseRisk('RG', undefined).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).message).toContain('has no unreleased releases');
  });
});

describe('ReleaseAssistantService.listReleases', () => {
  it('lists releases unreleased-first with project details', async () => {
    const { service } = serviceWith();
    const list = await service.listReleases('RG');
    expect(list.project).toEqual({ key: 'RG', name: 'Demo' });
    expect(list.releases.map((r) => r.name)).toEqual(['v1.0', 'v2.0', 'v0.9']);
    expect(list.omittedReleases).toBe(0);
  });
});

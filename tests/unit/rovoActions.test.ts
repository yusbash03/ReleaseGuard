import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/shared/errors';

/**
 * The Rovo action handlers: input validation, the project fallback to the
 * trusted context, and safe error envelopes. The service is mocked; its
 * behaviour is covered by tests/integration/releaseAssistantService.test.ts.
 */
const service = { listReleases: vi.fn(), getReleaseRisk: vi.fn() };
vi.mock('../../src/application/container', () => ({ createReleaseAssistantService: () => service }));

const { getReleaseRiskAction, listReleasesAction } = await import('../../src/rovo/actions');

beforeEach(() => {
  service.listReleases.mockReset().mockResolvedValue({ project: { key: 'RD', name: 'Demo' }, releases: [], omittedReleases: 0 });
  service.getReleaseRisk.mockReset().mockResolvedValue({ riskScore: 75 });
});

describe('Rovo actions', () => {
  it('uses the project key and release name the user gave', async () => {
    const response = await getReleaseRiskAction({ projectKey: ' RD ', releaseName: 'v1.0' });
    expect(response).toEqual({ ok: true, result: { riskScore: 75 } });
    expect(service.getReleaseRisk).toHaveBeenCalledWith('RD', 'v1.0');
  });

  it('falls back to the project of the current Jira page (Rovo context)', async () => {
    await getReleaseRiskAction({ context: { cloudId: 'abc', moduleKey: 'x', jira: { projectKey: 'RD', issueKey: 'RD-1' } } });
    expect(service.getReleaseRisk).toHaveBeenCalledWith('RD', undefined);

    await listReleasesAction({ context: { jira: { projectId: 10001 } } });
    expect(service.listReleases).toHaveBeenCalledWith('10001');
  });

  it('prefers the named project over the page context', async () => {
    await listReleasesAction({ projectKey: 'OPS', context: { jira: { projectKey: 'RD' } } });
    expect(service.listReleases).toHaveBeenCalledWith('OPS');
  });

  it('treats empty inputs as not given', async () => {
    await getReleaseRiskAction({ projectKey: 'RD', releaseName: '   ' });
    expect(service.getReleaseRisk).toHaveBeenCalledWith('RD', undefined);
  });

  it('asks for a project key when there is no project at all', async () => {
    const response = await listReleasesAction({});
    expect(response).toEqual({ ok: false, error: expect.stringContaining('Ask the user for the project key') });
    expect(service.listReleases).not.toHaveBeenCalled();
  });

  it('rejects invalid input types and oversized values', async () => {
    expect(await getReleaseRiskAction({ projectKey: 42 })).toMatchObject({ ok: false, error: expect.stringContaining('INVALID_INPUT') });
    expect(await getReleaseRiskAction({ projectKey: 'RD', releaseName: 'x'.repeat(300) })).toMatchObject({ ok: false });
    expect(service.getReleaseRisk).not.toHaveBeenCalled();
  });

  it('ignores a malformed context instead of failing', async () => {
    await listReleasesAction({ projectKey: 'RD', context: 'not-an-object' });
    expect(service.listReleases).toHaveBeenCalledWith('RD');
  });

  it("relays AppError messages (written for users) with their code", async () => {
    service.getReleaseRisk.mockRejectedValue(new AppError('NOT_FOUND', 'Project RD has no release called "v9".'));
    expect(await getReleaseRiskAction({ projectKey: 'RD', releaseName: 'v9' })).toEqual({
      ok: false,
      error: 'Project RD has no release called "v9". (NOT_FOUND)',
    });
  });

  it('hides internal details of unexpected errors', async () => {
    service.listReleases.mockRejectedValue(new Error('secret stack detail'));
    const response = await listReleasesAction({ projectKey: 'RD' });
    expect(response).toEqual({ ok: false, error: 'ReleaseGuard hit an unexpected error. Please try again.' });
  });
});

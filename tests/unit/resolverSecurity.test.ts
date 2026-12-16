import { describe, expect, it } from 'vitest';
import { getProjectIdFromContext } from '../../src/resolvers/context';
import { handle } from '../../src/resolvers/handle';
import { AppError } from '../../src/shared/errors';
import { parsePayload, releaseIdPayloadSchema } from '../../src/validation/schemas';

describe('resolver input validation', () => {
  it('accepts a numeric release id', () => {
    expect(parsePayload(releaseIdPayloadSchema, { releaseId: '10100' })).toEqual({ releaseId: '10100' });
  });

  it.each([
    ['missing payload', undefined],
    ['non-numeric id', { releaseId: 'abc' }],
    ['JQL injection attempt', { releaseId: '1 OR project = SECRET' }],
    ['number instead of string', { releaseId: 10100 }],
    ['client-supplied projectId (must come from context)', { releaseId: '10100', projectId: '999' }],
  ])('rejects %s with INVALID_INPUT', (_label, payload) => {
    expect(() => parsePayload(releaseIdPayloadSchema, payload)).toThrowError(
      expect.objectContaining({ code: 'INVALID_INPUT' })
    );
  });
});

describe('trusted project context', () => {
  it('reads the project id from the Forge extension context', () => {
    expect(getProjectIdFromContext({ extension: { project: { id: '10000', key: 'RG' } } })).toBe('10000');
    expect(getProjectIdFromContext({ extension: { project: { id: 10000 } } })).toBe('10000');
  });

  it('fails clearly when the page is not opened inside a project', () => {
    expect(() => getProjectIdFromContext({ extension: {} })).toThrowError(expect.objectContaining({ code: 'NO_PROJECT_CONTEXT' }));
    expect(() => getProjectIdFromContext({ extension: { project: { id: '../admin' } } })).toThrowError(
      expect.objectContaining({ code: 'NO_PROJECT_CONTEXT' })
    );
  });
});

describe('resolver error envelope', () => {
  it('wraps successful results', async () => {
    await expect(handle('t', () => 42)).resolves.toEqual({ ok: true, data: 42 });
  });

  it('returns the safe message and code of an AppError (e.g. permission denied)', async () => {
    const result = await handle('t', () => {
      throw new AppError('PERMISSION_DENIED', 'You do not have permission to view this Jira data.');
    });
    expect(result).toEqual({ ok: false, error: { code: 'PERMISSION_DENIED', message: 'You do not have permission to view this Jira data.' } });
  });

  it('hides the details of unexpected errors', async () => {
    const result = await handle('t', () => {
      throw new Error('secret internal detail: token=abc');
    });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(result).toMatchObject({ error: { code: 'INTERNAL_ERROR' } });
  });
});

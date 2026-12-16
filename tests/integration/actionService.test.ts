import { unavailableDevelopment } from '../../src/infrastructure/teamworkGraph/developmentRepository';
import { describe, expect, it } from 'vitest';
import { ActionService } from '../../src/application/actionService';
import { ReleaseService } from '../../src/application/releaseService';
import { JiraActionsRepository } from '../../src/infrastructure/jira/jiraActionsRepository';
import { JiraClient } from '../../src/infrastructure/jira/jiraClient';
import { JiraRepository } from '../../src/infrastructure/jira/jiraRepository';
import { ActionRepository } from '../../src/infrastructure/storage/actionRepository';
import { KvsAnalysisHistoryRepository } from '../../src/infrastructure/storage/analysisHistoryRepository';
import { executeActionPayloadSchema, parsePayload } from '../../src/validation/schemas';
import { NOW } from '../fixtures/builders';
import { fakeJira, jiraIssue, type FakeCall } from '../fixtures/fakeJira';
import { memoryStore } from '../fixtures/memoryStore';

const FINDING = 'critical_unresolved_issue:RG-1';
type Reply = { status: number; body?: unknown };

interface JiraOptions {
  canComment?: boolean;
  canCreate?: boolean;
  canLink?: boolean;
  commentStatus?: number;
  rejectFixVersion?: boolean;
  linkStatus?: number;
}

/** A fake Jira with one release (10100) whose RG-1 is a critical unresolved issue. */
function jiraWith(options: JiraOptions = {}) {
  const { canComment = true, canCreate = true, canLink = true, commentStatus = 201, rejectFixVersion = false, linkStatus = 201 } = options;
  let createdLinks = 0;
  let createdFixVersion = false;

  return (call: FakeCall): Reply => {
    const { method, path, body } = call;
    if (path === '/rest/api/3/project/10000') return { status: 200, body: { id: '10000', key: 'RG', name: 'Demo' } };
    if (path === '/rest/api/3/version/10100') return { status: 200, body: { id: '10100', projectId: '10000', name: 'v1.0' } };
    if (method === 'POST' && path === '/rest/api/3/search/jql') {
      return { status: 200, body: { isLast: true, issues: [jiraIssue('RG-1', { priority: { name: 'Highest' } })] } };
    }
    if (path.startsWith('/rest/api/3/mypermissions')) {
      return {
        status: 200,
        body: {
          permissions: {
            ADD_COMMENTS: { havePermission: canComment },
            CREATE_ISSUES: { havePermission: canCreate },
            LINK_ISSUES: { havePermission: canLink },
          },
        },
      };
    }
    if (method === 'POST' && path === '/rest/api/3/issue/RG-1/comment') return { status: commentStatus, body: { id: '500' } };
    if (method === 'GET' && path === '/rest/api/3/issue/RG-1/comment/500') return { status: 200, body: { id: '500' } };
    if (path === '/rest/api/3/issue/createmeta/10000/issuetypes') {
      return { status: 200, body: { issueTypes: [{ id: '3', name: 'Sub-task', subtask: true }, { id: '1', name: 'Task' }] } };
    }
    if (method === 'POST' && path === '/rest/api/3/issue') {
      const fields = (body as { fields: Record<string, unknown> }).fields;
      if (rejectFixVersion && 'fixVersions' in fields) return { status: 400, body: { errors: { fixVersions: 'not on screen' } } };
      createdFixVersion = 'fixVersions' in fields;
      return { status: 201, body: { id: '900', key: 'RG-99' } };
    }
    if (method === 'POST' && path === '/rest/api/3/issueLink') {
      if (linkStatus === 201) createdLinks += 1;
      return { status: linkStatus };
    }
    if (method === 'GET' && path.startsWith('/rest/api/3/issue/RG-99?')) {
      return {
        status: 200,
        body: {
          key: 'RG-99',
          fields: {
            summary: 'x',
            fixVersions: createdFixVersion ? [{ id: '10100' }] : [],
            issuelinks: createdLinks > 0 ? [{ type: { name: 'Relates' }, outwardIssue: { key: 'RG-1' } }] : [],
          },
        },
      };
    }
    return { status: 404 };
  };
}

function setup(options: JiraOptions = {}) {
  const fake = fakeJira(jiraWith(options));
  const client = new JiraClient(fake.request, { sleep: async () => undefined });
  const store = memoryStore();
  let ids = 0;
  const service = new ActionService({
    releases: new ReleaseService({ jira: new JiraRepository(client), history: new KvsAnalysisHistoryRepository(store), development: unavailableDevelopment('Not configured in this test.'), now: () => NOW }),
    jiraActions: new JiraActionsRepository(client),
    actions: new ActionRepository(store, () => NOW),
    now: () => NOW,
    newId: () => `exec-${++ids}`,
  });
  const writes = () => fake.calls.filter((c) => c.method === 'POST' && c.path !== '/rest/api/3/search/jql');
  return { service, calls: fake.calls, writes, store };
}

describe('ActionService.preview', () => {
  it('builds the comment from the live finding and changes nothing in Jira', async () => {
    const { service, writes } = setup();
    const preview = await service.preview('10000', '10100', FINDING, 'add_comment');
    expect(preview.targetIssueKey).toBe('RG-1');
    expect(preview.paragraphs[0]).toBe('ReleaseGuard AI flagged this issue as a risk to release v1.0: Critical issue RG-1 is unresolved.');
    expect(preview.paragraphs.join(' ')).toContain('Recommended action:');
    expect(writes()).toHaveLength(0);
  });

  it('rejects a finding that no longer applies (CONFLICT), without writing', async () => {
    const { service, writes } = setup();
    await expect(service.preview('10000', '10100', 'overdue_task:RG-1', 'add_comment')).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(writes()).toHaveLength(0);
  });
});

describe('ActionService.execute: add comment', () => {
  it('adds the previewed comment as ADF, verifies it, and records who requested it', async () => {
    const { service, calls } = setup();
    const preview = await service.preview('10000', '10100', FINDING, 'add_comment');
    const execution = await service.execute('10000', '10100', FINDING, 'add_comment', 'acc-123');

    expect(execution).toMatchObject({
      status: 'succeeded',
      requestedBy: 'acc-123',
      result: { issueKey: 'RG-1', path: '/browse/RG-1' },
      errorMessage: null,
    });
    const post = calls.find((c) => c.method === 'POST' && c.path === '/rest/api/3/issue/RG-1/comment');
    const sentText = (post?.body as { body: { content: Array<{ content: Array<{ text: string }> }> } }).body.content.map((p) => p.content[0]?.text);
    expect(sentText).toEqual(preview.paragraphs);
    expect(calls.some((c) => c.method === 'GET' && c.path === '/rest/api/3/issue/RG-1/comment/500')).toBe(true);

    const availability = await service.getAvailability('10000', '10100');
    expect(availability.executions).toHaveLength(1);
    expect(availability.permissions).toEqual({ addComments: true, createIssues: true, linkIssues: true });
  });

  it('does not repeat an action that already succeeded', async () => {
    const { service, writes } = setup();
    await service.execute('10000', '10100', FINDING, 'add_comment', 'acc-1');
    await expect(service.execute('10000', '10100', FINDING, 'add_comment', 'acc-2')).rejects.toMatchObject({
      code: 'CONFLICT',
      message: expect.stringContaining('already done (RG-1)'),
    });
    expect(writes().filter((c) => c.path.endsWith('/comment'))).toHaveLength(1);
  });

  it('lets only one of two simultaneous requests run', async () => {
    const { service, writes } = setup();
    const results = await Promise.allSettled([
      service.execute('10000', '10100', FINDING, 'add_comment', 'acc-1'),
      service.execute('10000', '10100', FINDING, 'add_comment', 'acc-1'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(writes().filter((c) => c.path.endsWith('/comment'))).toHaveLength(1);
  });

  it('refuses when the user lacks the Jira permission, before writing anything', async () => {
    const { service, writes } = setup({ canComment: false });
    await expect(service.execute('10000', '10100', FINDING, 'add_comment', 'acc-1')).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(writes()).toHaveLength(0);
  });

  it('reports a failed Jira write as failed (never as success), records it, and allows a retry', async () => {
    const failing = setup({ commentStatus: 500 });
    const execution = await failing.service.execute('10000', '10100', FINDING, 'add_comment', 'acc-1');
    expect(execution).toMatchObject({ status: 'failed', result: null });
    expect(execution.errorMessage).toContain('HTTP 500');

    const history = await failing.service.getAvailability('10000', '10100');
    expect(history.executions[0]?.status).toBe('failed');
    // Claim was released, so a retry is attempted (and fails again here).
    await expect(failing.service.execute('10000', '10100', FINDING, 'add_comment', 'acc-1')).resolves.toMatchObject({ status: 'failed' });
  });
});

describe('ActionService.execute: create remediation issue', () => {
  it('creates a labelled issue in the release, links it to the source issue and verifies both', async () => {
    const { service, calls } = setup();
    const execution = await service.execute('10000', '10100', FINDING, 'create_remediation_issue', 'acc-1');

    expect(execution).toMatchObject({ status: 'succeeded', result: { issueKey: 'RG-99', path: '/browse/RG-99' } });
    const create = calls.find((c) => c.method === 'POST' && c.path === '/rest/api/3/issue');
    expect(create?.body).toMatchObject({
      fields: {
        project: { id: '10000' },
        issuetype: { id: '1' }, // Task, not the sub-task type
        summary: 'Resolve release risk for v1.0: Critical issue RG-1 is unresolved',
        labels: ['releaseguard'],
        fixVersions: [{ id: '10100' }],
        description: { type: 'doc', version: 1 },
      },
    });
    expect(calls.some((c) => c.path === '/rest/api/3/issueLink')).toBe(true);
  });

  it('retries without the Fix version when Jira rejects it, and reports a partial success', async () => {
    const { service, writes } = setup({ rejectFixVersion: true });
    const execution = await service.execute('10000', '10100', FINDING, 'create_remediation_issue', 'acc-1');
    expect(execution.status).toBe('partially_succeeded');
    expect(execution.result?.detail).toContain('Fix version');
    expect(writes().filter((c) => c.path === '/rest/api/3/issue')).toHaveLength(2);
  });

  it('treats a failed link as partial success and never creates a second issue', async () => {
    const { service, writes } = setup({ linkStatus: 500 });
    const execution = await service.execute('10000', '10100', FINDING, 'create_remediation_issue', 'acc-1');
    expect(execution.status).toBe('partially_succeeded');
    expect(execution.result?.detail).toContain('could not be linked to RG-1');
    await expect(service.execute('10000', '10100', FINDING, 'create_remediation_issue', 'acc-1')).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(writes().filter((c) => c.path === '/rest/api/3/issue')).toHaveLength(1);
  });

  it('skips linking, and says so, when the user cannot link issues', async () => {
    const { service, calls } = setup({ canLink: false });
    const execution = await service.execute('10000', '10100', FINDING, 'create_remediation_issue', 'acc-1');
    expect(execution.status).toBe('partially_succeeded');
    expect(execution.result?.detail).toContain('do not have permission to link');
    expect(calls.some((c) => c.path === '/rest/api/3/issueLink')).toBe(false);
  });
});

describe('execute payload validation', () => {
  it.each([
    ['missing confirmation', { releaseId: '10100', findingId: FINDING, actionType: 'add_comment' }],
    ['confirmed as a string', { releaseId: '10100', findingId: FINDING, actionType: 'add_comment', confirmed: 'true' }],
    ['unknown action type', { releaseId: '10100', findingId: FINDING, actionType: 'delete_issue', confirmed: true }],
    ['malformed finding id', { releaseId: '10100', findingId: 'x:RG-1 OR 1=1', actionType: 'add_comment', confirmed: true }],
    ['client-supplied comment text', { releaseId: '10100', findingId: FINDING, actionType: 'add_comment', confirmed: true, text: 'hi' }],
  ])('rejects %s', (_label, payload) => {
    expect(() => parsePayload(executeActionPayloadSchema, payload)).toThrowError(expect.objectContaining({ code: 'INVALID_INPUT' }));
  });
});

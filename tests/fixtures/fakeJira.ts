import type { Route } from '@forge/api';
import type { JiraHttpResponse, JiraRequestFn } from '../../src/infrastructure/jira/jiraClient';

/**
 * A scriptable fake for Forge's requestJira, used by integration tests.
 * Each handler receives the request path (and parsed JSON body) and returns
 * a status + body, exactly as Jira's REST API would.
 */

export interface FakeCall {
  method: string;
  path: string;
  body: unknown;
}

export type FakeHandler = (call: FakeCall) => { status: number; body?: unknown; headers?: Record<string, string> };

export function jsonResponse(status: number, body: unknown = {}, headers: Record<string, string> = {}): JiraHttpResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => headers[name] ?? headers[name.toLowerCase()] ?? null },
    json: async () => body,
  };
}

export function fakeJira(handler: FakeHandler): { request: JiraRequestFn; calls: FakeCall[] } {
  const calls: FakeCall[] = [];
  const request: JiraRequestFn = async (route: Route, init) => {
    const call: FakeCall = {
      method: init?.method ?? 'GET',
      path: route.value,
      body: init?.body ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const { status, body, headers } = handler(call);
    return jsonResponse(status, body, headers);
  };
  return { request, calls };
}

/** Builds a Jira search-API issue as returned by POST /rest/api/3/search/jql. */
export function jiraIssue(key: string, fields: Record<string, unknown> = {}): unknown {
  return {
    id: String(Math.abs(hash(key))),
    key,
    fields: {
      summary: `Summary of ${key}`,
      status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
      priority: { name: 'Medium' },
      issuetype: { name: 'Task' },
      duedate: null,
      assignee: null,
      issuelinks: [],
      ...fields,
    },
  };
}

function hash(value: string): number {
  let h = 0;
  for (const char of value) {
    h = (h * 31 + char.charCodeAt(0)) | 0;
  }
  return h;
}

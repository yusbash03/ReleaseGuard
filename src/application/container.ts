import { randomUUID } from 'node:crypto';
import { asUser } from '@forge/api';
import { JiraActionsRepository } from '../infrastructure/jira/jiraActionsRepository';
import { JiraClient } from '../infrastructure/jira/jiraClient';
import { JiraRepository } from '../infrastructure/jira/jiraRepository';
import { ActionRepository } from '../infrastructure/storage/actionRepository';
import { KvsAnalysisHistoryRepository } from '../infrastructure/storage/analysisHistoryRepository';
import { forgeKeyValueStore } from '../infrastructure/storage/keyValueStore';
import { ActionService } from './actionService';
import { ReleaseAssistantService } from './releaseAssistantService';
import { ReleaseService } from './releaseService';

/**
 * Composition root: the only place that wires real Forge APIs into the
 * application. Everything else receives its dependencies, which keeps it
 * testable with fakes.
 *
 * Services are built per request because `asUser()` acts as the user who
 * triggered the current invocation.
 */

function createJiraClient(): JiraClient {
  // asUser(): Jira applies the current user's permissions to every call.
  return new JiraClient((route, init) => asUser().requestJira(route, init));
}

export function createReleaseService(jiraClient: JiraClient = createJiraClient()): ReleaseService {
  return new ReleaseService({
    jira: new JiraRepository(jiraClient),
    history: new KvsAnalysisHistoryRepository(forgeKeyValueStore),
    now: () => new Date(),
  });
}

/** For the Rovo agent's actions: the same services, also acting as the user. */
export function createReleaseAssistantService(): ReleaseAssistantService {
  const jiraClient = createJiraClient();
  return new ReleaseAssistantService({ releases: createReleaseService(jiraClient), jira: new JiraRepository(jiraClient) });
}

export function createActionService(): ActionService {
  const jiraClient = createJiraClient();
  const now = (): Date => new Date();
  return new ActionService({
    releases: createReleaseService(jiraClient),
    jiraActions: new JiraActionsRepository(jiraClient),
    actions: new ActionRepository(forgeKeyValueStore, now),
    now,
    newId: () => randomUUID(),
  });
}

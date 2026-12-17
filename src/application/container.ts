import { randomUUID } from 'node:crypto';
import { asUser } from '@forge/api';
import { JiraActionsRepository } from '../infrastructure/jira/jiraActionsRepository';
import { JiraClient } from '../infrastructure/jira/jiraClient';
import { JiraRepository } from '../infrastructure/jira/jiraRepository';
import { ActionRepository } from '../infrastructure/storage/actionRepository';
import { KvsAnalysisHistoryRepository } from '../infrastructure/storage/analysisHistoryRepository';
import { forgeKeyValueStore } from '../infrastructure/storage/keyValueStore';
import { JiraDevelopmentRepository } from '../infrastructure/jira/jiraDevelopmentRepository';
import {
  TeamworkGraphDevelopmentRepository,
  unavailableDevelopment,
  withFallback,
  type DevelopmentRepository,
} from '../infrastructure/teamworkGraph/developmentRepository';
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

/**
 * Teamwork Graph needs the site's cloud id to build work item ARIs. It comes
 * from the trusted Forge context; without it, the pull request check is
 * reported as not evaluated.
 */
function createDevelopmentRepository(cloudId: string | null, jiraClient: JiraClient): DevelopmentRepository {
  // asUser(): Teamwork Graph only returns objects the current user can see.
  const teamworkGraph = cloudId
    ? new TeamworkGraphDevelopmentRepository(
        (query, variables, operationName) => asUser().requestTeamworkGraph(query, variables, operationName),
        cloudId
      )
    : unavailableDevelopment('The Jira site id was not available, so Teamwork Graph could not be queried.');
  // Fallback: Jira's own development information (less detail, same source data).
  return withFallback(teamworkGraph, new JiraDevelopmentRepository(jiraClient));
}

export function createReleaseService(cloudId: string | null, jiraClient: JiraClient = createJiraClient()): ReleaseService {
  return new ReleaseService({
    jira: new JiraRepository(jiraClient),
    history: new KvsAnalysisHistoryRepository(forgeKeyValueStore),
    development: createDevelopmentRepository(cloudId, jiraClient),
    now: () => new Date(),
  });
}

/** For the Rovo agent's actions: the same services, also acting as the user. */
export function createReleaseAssistantService(cloudId: string | null): ReleaseAssistantService {
  const jiraClient = createJiraClient();
  return new ReleaseAssistantService({ releases: createReleaseService(cloudId, jiraClient), jira: new JiraRepository(jiraClient) });
}

export function createActionService(cloudId: string | null): ActionService {
  const jiraClient = createJiraClient();
  const now = (): Date => new Date();
  return new ActionService({
    releases: createReleaseService(cloudId, jiraClient),
    jiraActions: new JiraActionsRepository(jiraClient),
    actions: new ActionRepository(forgeKeyValueStore, now),
    now,
    newId: () => randomUUID(),
  });
}

import { asUser } from '@forge/api';
import { kvs } from '@forge/kvs';
import { JiraClient } from '../infrastructure/jira/jiraClient';
import { JiraRepository } from '../infrastructure/jira/jiraRepository';
import { KvsAnalysisHistoryRepository } from '../infrastructure/storage/analysisHistoryRepository';
import { ReleaseService } from './releaseService';

/**
 * Composition root: the only place that wires real Forge APIs into the
 * application. Everything else receives its dependencies, which keeps it
 * testable with fakes.
 *
 * A new service is built per request because `asUser()` acts as the user
 * who triggered the current invocation.
 */
export function createReleaseService(): ReleaseService {
  // asUser(): Jira applies the current user's permissions to every call.
  const jiraClient = new JiraClient((route, init) => asUser().requestJira(route, init));
  return new ReleaseService({
    jira: new JiraRepository(jiraClient),
    history: new KvsAnalysisHistoryRepository(kvs),
    now: () => new Date(),
  });
}

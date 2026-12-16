import React from 'react';
import type { AsyncState } from '../hooks/useAsync';
import type { ActionAvailability, AnalysisHistoryEntry, RemediationActionType } from '../types/contracts';
import { EmptyState, ErrorBanner, EvidenceLink, Lozenge, Panel, Spinner } from '../components/common';
import {
  classificationAppearance,
  classificationLabel,
  formatDateTime,
  formatDelta,
  readinessAppearance,
  readinessLabel,
} from '../utils/format';

const ACTION_LABEL: Record<RemediationActionType, string> = {
  add_comment: 'Added comment',
  create_remediation_issue: 'Created remediation issue',
};

/** Previous analyses and remediation actions for the selected release (newest first). */
export function ActivityPage({
  history,
  onRetry,
  actions,
  onRetryActions,
}: {
  history: AsyncState<AnalysisHistoryEntry[]>;
  onRetry: () => void;
  actions: AsyncState<ActionAvailability>;
  onRetryActions: () => void;
}) {
  return (
    <div className="rg-stack">
      <ActionHistory actions={actions} onRetry={onRetryActions} />
      <AnalysisHistory history={history} onRetry={onRetry} />
    </div>
  );
}

function ActionHistory({ actions, onRetry }: { actions: AsyncState<ActionAvailability>; onRetry: () => void }) {
  if (actions.status === 'loading' || actions.status === 'idle') return <Spinner label="Loading action history…" />;
  if (actions.status === 'error') return <ErrorBanner error={actions.error} onRetry={onRetry} />;
  const executions = actions.data.executions;
  return (
    <Panel title="Remediation actions">
      {executions.length === 0 ? (
        <p className="rg-subtle">No actions yet. Actions you confirm on a finding are recorded here with their verified result.</p>
      ) : (
        <div className="rg-table-wrap">
          <table className="rg-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Action</th>
                <th>Finding</th>
                <th>Result</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {executions.map((execution) => (
                <tr key={execution.id}>
                  <td className="rg-nowrap">{formatDateTime(execution.executedAt)}</td>
                  <td>{ACTION_LABEL[execution.actionType]}</td>
                  <td className="rg-nowrap">{execution.findingId.split(':')[1]}</td>
                  <td>
                    <Lozenge appearance={execution.status === 'succeeded' ? 'success' : execution.status === 'failed' ? 'removed' : 'moved'}>
                      {execution.status === 'succeeded' ? 'Succeeded' : execution.status === 'failed' ? 'Failed' : 'Partial'}
                    </Lozenge>
                  </td>
                  <td>
                    {execution.result ? (
                      <>
                        <EvidenceLink path={execution.result.path}>{execution.result.issueKey}</EvidenceLink> {execution.result.detail}
                      </>
                    ) : (
                      <span className="rg-subtle">{execution.errorMessage}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function AnalysisHistory({ history, onRetry }: { history: AsyncState<AnalysisHistoryEntry[]>; onRetry: () => void }) {
  if (history.status === 'loading' || history.status === 'idle') return <Spinner label="Loading analysis history…" />;
  if (history.status === 'error') return <ErrorBanner error={history.error} onRetry={onRetry} />;
  if (history.data.length === 0) {
    return <EmptyState title="No analyses yet">Each time this release is analysed, the result is recorded here.</EmptyState>;
  }

  return (
    <Panel title="Analysis history">
      <div className="rg-table-wrap">
        <table className="rg-table">
          <thead>
            <tr>
              <th>When</th>
              <th>Score</th>
              <th>Change</th>
              <th>Classification</th>
              <th>Readiness</th>
              <th>Issues</th>
              <th>Unresolved</th>
              <th>Rules</th>
            </tr>
          </thead>
          <tbody>
            {history.data.map((entry, index) => {
              const older = history.data[index + 1];
              return (
                <tr key={entry.evaluatedAt}>
                  <td className="rg-nowrap">{formatDateTime(entry.evaluatedAt)}</td>
                  <td>{entry.riskScore}</td>
                  <td className="rg-subtle">{older ? formatDelta(entry.riskScore, older.riskScore) : '—'}</td>
                  <td>
                    <Lozenge appearance={classificationAppearance[entry.riskClassification]}>{classificationLabel[entry.riskClassification]}</Lozenge>
                  </td>
                  <td>
                    <Lozenge appearance={readinessAppearance[entry.readinessStatus]}>{readinessLabel[entry.readinessStatus]}</Lozenge>
                  </td>
                  <td>{entry.counts.evaluatedIssues}</td>
                  <td>{entry.counts.unresolvedIssues}</td>
                  <td className="rg-subtle">{entry.analysisVersion}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

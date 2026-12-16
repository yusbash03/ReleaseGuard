import React from 'react';
import type { AsyncState } from '../hooks/useAsync';
import type { AnalysisHistoryEntry } from '../types/contracts';
import { EmptyState, ErrorBanner, Lozenge, Panel, Spinner } from '../components/common';
import {
  classificationAppearance,
  classificationLabel,
  formatDateTime,
  formatDelta,
  readinessAppearance,
  readinessLabel,
} from '../utils/format';

/** Previous analyses of the selected release (newest first). */
export function ActivityPage({ history, onRetry }: { history: AsyncState<AnalysisHistoryEntry[]>; onRetry: () => void }) {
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

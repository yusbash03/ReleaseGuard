import React from 'react';
import type { AsyncState } from '../hooks/useAsync';
import type { ReleaseDetails, ReleaseSummary } from '../types/contracts';
import { Banner, EmptyState, ErrorBanner, Lozenge, Panel, Spinner } from '../components/common';
import { IssueTable } from '../components/IssueTable';
import { formatDate, releaseStatusAppearance, releaseStatusLabel } from '../utils/format';

/** All project releases, plus the selected release's metadata and issues. */
export function ReleasesPage({
  releases,
  selectedRelease,
  onSelect,
  details,
  onRetryDetails,
}: {
  releases: ReleaseSummary[];
  selectedRelease: ReleaseSummary | null;
  onSelect: (id: string) => void;
  details: AsyncState<ReleaseDetails>;
  onRetryDetails: () => void;
}) {
  return (
    <div className="rg-stack">
      <Panel title={`Releases (${releases.length})`}>
        <div className="rg-table-wrap">
          <table className="rg-table rg-table--selectable">
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>Start</th>
                <th>Release</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              {releases.map((release) => (
                <tr
                  key={release.id}
                  className={release.id === selectedRelease?.id ? 'is-selected' : undefined}
                  onClick={() => onSelect(release.id)}
                >
                  <td>
                    <button type="button" className="rg-link" onClick={() => onSelect(release.id)}>
                      {release.name}
                    </button>
                  </td>
                  <td className="rg-nowrap">
                    <Lozenge appearance={releaseStatusAppearance[release.status]}>{releaseStatusLabel[release.status]}</Lozenge>{' '}
                    {release.overdue && <Lozenge appearance="removed">Overdue</Lozenge>}
                  </td>
                  <td className="rg-nowrap">{formatDate(release.startDate)}</td>
                  <td className="rg-nowrap">{formatDate(release.releaseDate)}</td>
                  <td className="rg-subtle">{release.description ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {selectedRelease && (
        <Panel title={`Issues in ${selectedRelease.name}`}>
          {details.status === 'loading' || details.status === 'idle' ? (
            <Spinner label="Loading issues from Jira…" />
          ) : details.status === 'error' ? (
            <ErrorBanner error={details.error} onRetry={onRetryDetails} />
          ) : details.data.issues.length === 0 ? (
            <EmptyState title="No issues in this release">
              Set the Fix version of Jira issues to “{selectedRelease.name}” to include them in this release.
            </EmptyState>
          ) : (
            <>
              {details.data.truncated && (
                <Banner appearance="warning" title="Large release">
                  Only the first {details.data.issues.length} issues are shown and analysed.
                </Banner>
              )}
              <IssueTable issues={details.data.issues} />
            </>
          )}
        </Panel>
      )}
    </div>
  );
}

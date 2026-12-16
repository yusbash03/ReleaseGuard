import React from 'react';
import type { DependencyEdge, ReleaseAnalysis } from '../types/contracts';
import { EmptyState, EvidenceLink, Lozenge, Panel } from '../components/common';
import { statusCategoryAppearance } from '../utils/format';

/** Jira "Blocks" relationships affecting the release, unresolved first. */
export function DependenciesPage({ analysis }: { analysis: ReleaseAnalysis }) {
  const { edges, longestChain } = analysis.dependencies;

  if (edges.length === 0) {
    return (
      <EmptyState title="No blocking dependencies recorded">
        None of this release’s issues have a Jira “is blocked by” link. ReleaseGuard only reports dependencies that are recorded in
        Jira; it never infers them.
      </EmptyState>
    );
  }

  const unresolved = edges.filter((edge) => edge.unresolved);
  const resolved = edges.filter((edge) => !edge.unresolved);

  return (
    <div className="rg-stack">
      {longestChain.length > 0 && (
        <Panel title="Longest blocking chain">
          <p className="rg-chain">
            {longestChain.map((key, index) => (
              <React.Fragment key={key}>
                {index > 0 && <span className="rg-chain__arrow"> → </span>}
                <EvidenceLink path={`/browse/${encodeURIComponent(key)}`}>{key}</EvidenceLink>
              </React.Fragment>
            ))}
          </p>
          <p className="rg-subtle">Each issue must be finished before the next one can be.</p>
        </Panel>
      )}
      <Panel title={`Unresolved (${unresolved.length})`}>
        {unresolved.length === 0 ? <p className="rg-subtle">All recorded blockers are done.</p> : <EdgeTable edges={unresolved} />}
      </Panel>
      {resolved.length > 0 && (
        <Panel title={`Resolved (${resolved.length})`}>
          <EdgeTable edges={resolved} />
        </Panel>
      )}
    </div>
  );
}

function EdgeTable({ edges }: { edges: DependencyEdge[] }) {
  return (
    <div className="rg-table-wrap">
      <table className="rg-table">
        <thead>
          <tr>
            <th>Blocker</th>
            <th>Blocker status</th>
            <th>Blocks</th>
            <th>Blocked issue status</th>
            <th>Blocker owner</th>
          </tr>
        </thead>
        <tbody>
          {edges.map((edge) => (
            <tr key={`${edge.blocker.key}->${edge.blocked.key}`}>
              <td>
                <EvidenceLink path={edge.blocker.path}>{edge.blocker.key}</EvidenceLink> {edge.blocker.summary}
                {!edge.blockerInRelease && <span className="rg-tag">Outside this release</span>}
              </td>
              <td>
                <Lozenge appearance={statusCategoryAppearance[edge.blocker.statusCategory]}>{edge.blocker.status}</Lozenge>
              </td>
              <td>
                <EvidenceLink path={edge.blocked.path}>{edge.blocked.key}</EvidenceLink> {edge.blocked.summary}
              </td>
              <td>
                <Lozenge appearance={statusCategoryAppearance[edge.blocked.statusCategory]}>{edge.blocked.status}</Lozenge>
              </td>
              <td>
                {edge.blockerInRelease
                  ? edge.blocker.assignee?.displayName ?? <span className="rg-subtle">Unassigned</span>
                  : <span className="rg-subtle">Not available</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

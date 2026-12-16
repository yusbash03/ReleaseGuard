import React from 'react';
import type { ReleaseAnalysis } from '../types/contracts';
import { ActionButtons } from '../components/ActionButtons';
import { EmptyState, EvidenceLink, Lozenge, Panel } from '../components/common';
import { severityAppearance, severityLabel } from '../utils/format';

/**
 * One recommendation per finding, most impactful first, each with the
 * remediation actions the user may take (always confirmed first).
 */
export function RecommendationsPage({ analysis }: { analysis: ReleaseAnalysis }) {
  if (analysis.findings.length === 0) {
    return <EmptyState title="No recommendations">There are no findings to act on from the checks that ran.</EmptyState>;
  }
  return (
    <Panel title={`Recommended actions (${analysis.findings.length})`}>
      <ol className="rg-reco-list">
        {analysis.findings.map((finding) => (
          <li key={finding.id}>
            <div className="rg-inline">
              <Lozenge appearance={severityAppearance[finding.severity]}>{severityLabel[finding.severity]}</Lozenge>
              <strong>{finding.recommendation}</strong>
            </div>
            <p className="rg-subtle">
              Why: {finding.title}. Resolving it removes {finding.riskPoints} risk points. Evidence:{' '}
              <EvidenceLink path={finding.source.path}>{finding.source.externalId}</EvidenceLink>
              {finding.owner ? ` · Suggested owner: ${finding.owner.displayName}` : ' · No owner assigned in Jira'}
            </p>
            <ActionButtons finding={finding} />
          </li>
        ))}
      </ol>
    </Panel>
  );
}

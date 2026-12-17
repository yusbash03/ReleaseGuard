import React from 'react';
import type { ReleaseAnalysis } from '../types/contracts';
import { Banner, EvidenceLink, Lozenge, Metric, Panel } from '../components/common';
import { FindingCard } from '../components/FindingCard';
import {
  classificationAppearance,
  classificationLabel,
  formatDateTime,
  formatDelta,
  readinessAppearance,
  readinessLabel,
} from '../utils/format';

/** Release health at a glance: score, readiness, top blockers and coverage. */
export function OverviewPage({ analysis, onNavigate }: { analysis: ReleaseAnalysis; onNavigate: (tab: string) => void }) {
  const topFindings = analysis.findings.slice(0, 3);
  const notEvaluated = analysis.checks.filter((check) => check.status === 'not_evaluated');

  return (
    <div className="rg-stack">
      {analysis.warnings.map((warning) => (
        <Banner key={warning} appearance="warning" title="Partial result">
          {warning}
        </Banner>
      ))}

      <div className="rg-score-row">
        <div className={`rg-score rg-score--${analysis.riskClassification}`}>
          <span className="rg-score__value">{analysis.riskScore}</span>
          <span className="rg-score__max">/ 100</span>
        </div>
        <div className="rg-score-meta">
          <div className="rg-inline">
            <Lozenge appearance={classificationAppearance[analysis.riskClassification]}>
              {classificationLabel[analysis.riskClassification]}
            </Lozenge>
            <Lozenge appearance={readinessAppearance[analysis.readinessStatus]}>{readinessLabel[analysis.readinessStatus]}</Lozenge>
          </div>
          <p className="rg-subtle">
            Analysed {formatDateTime(analysis.evaluatedAt)}
            {analysis.previous && (
              <>
                {' · '}
                {formatDelta(analysis.riskScore, analysis.previous.riskScore)} since {formatDateTime(analysis.previous.evaluatedAt)}
              </>
            )}
          </p>
          {analysis.uncappedScore > analysis.riskScore && (
            <p className="rg-subtle">Findings add up to {analysis.uncappedScore} points; the score is capped at 100.</p>
          )}
          {analysis.remediationIssueKeys.length > 0 && (
            // Remediation issues carry the "releaseguard" label. Their risk is
            // already counted on the issue they fix, so they are not scored again.
            <p className="rg-subtle">
              Remediation in progress (not scored separately): {analysis.remediationIssueKeys.join(', ')}
            </p>
          )}
        </div>
      </div>

      <div className="rg-metrics">
        <Metric label="Issues evaluated" value={analysis.counts.evaluatedIssues} />
        <Metric label="Unresolved" value={analysis.counts.unresolvedIssues} />
        <Metric label="Critical findings" value={analysis.counts.criticalFindings} />
        <Metric label="High findings" value={analysis.counts.highFindings} />
        <Metric label="Other findings" value={analysis.counts.otherFindings} />
        <Metric label="Open dependencies" value={analysis.dependencies.unresolvedCount} />
        {analysis.development.status === 'available' && (
          <Metric
            label={analysis.development.source === 'jira_development' ? 'Done issues with open PRs' : 'Linked pull requests'}
            value={analysis.development.linkedPullRequests}
          />
        )}
      </div>
      {/* Where pull request data came from, or why it was unavailable (Teamwork Graph is optional). */}
      <p className="rg-subtle">
        Pull requests{analysis.development.source === 'teamwork_graph' ? ' (Atlassian Teamwork Graph)' : ''}: {analysis.development.detail}
      </p>

      <Panel
        title="Top blockers"
        actions={
          analysis.findings.length > 3 ? (
            <button type="button" className="rg-button rg-button--subtle" onClick={() => onNavigate('risk')}>
              View all {analysis.findings.length} findings
            </button>
          ) : undefined
        }
      >
        {topFindings.length === 0 ? (
          <p className="rg-subtle">
            No risks were found by the checks that ran. Review the checks below that could not be evaluated before releasing.
          </p>
        ) : (
          <div className="rg-stack rg-stack--tight">
            {topFindings.map((finding, index) => (
              <FindingCard key={finding.id} finding={finding} defaultOpen={index === 0} />
            ))}
          </div>
        )}
      </Panel>

      {analysis.dependencies.longestChain.length > 0 && (
        <Panel title="Longest blocking chain">
          <p className="rg-chain">
            {analysis.dependencies.longestChain.map((key, index) => (
              <React.Fragment key={key}>
                {index > 0 && <span className="rg-chain__arrow"> blocks </span>}
                <EvidenceLink path={`/browse/${encodeURIComponent(key)}`}>{key}</EvidenceLink>
              </React.Fragment>
            ))}
          </p>
        </Panel>
      )}

      {notEvaluated.length > 0 && (
        <Panel title="Not evaluated">
          <ul className="rg-check-list">
            {notEvaluated.map((check) => (
              <li key={check.category}>
                <strong>{check.label}.</strong> <span className="rg-subtle">{check.detail}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

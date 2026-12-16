import React from 'react';
import type { ReleaseAnalysis, Severity } from '../types/contracts';
import { Lozenge, Panel } from '../components/common';
import { FindingCard } from '../components/FindingCard';
import { severityLabel } from '../utils/format';

const SEVERITY_ORDER: Severity[] = ['critical', 'high', 'medium', 'low'];

/** Every finding grouped by severity, plus how each check was evaluated. */
export function RiskPage({ analysis }: { analysis: ReleaseAnalysis }) {
  return (
    <div className="rg-stack">
      {SEVERITY_ORDER.map((severity) => {
        const findings = analysis.findings.filter((finding) => finding.severity === severity);
        if (findings.length === 0) return null;
        return (
          <Panel key={severity} title={`${severityLabel[severity]} (${findings.length})`}>
            <div className="rg-stack rg-stack--tight">
              {findings.map((finding) => (
                <FindingCard key={finding.id} finding={finding} />
              ))}
            </div>
          </Panel>
        );
      })}
      {analysis.findings.length === 0 && (
        <Panel>
          <p className="rg-subtle">No risks were found by the checks that ran.</p>
        </Panel>
      )}

      <Panel title="How this score was calculated">
        <p className="rg-subtle">
          Score = sum of finding points, capped at 100. 0–24 low, 25–49 moderate, 50–74 high, 75–100 critical. Rules version{' '}
          {analysis.analysisVersion}.
        </p>
        <table className="rg-table">
          <thead>
            <tr>
              <th>Check</th>
              <th>Result</th>
              <th>How it is evaluated</th>
            </tr>
          </thead>
          <tbody>
            {analysis.checks.map((check) => (
              <tr key={check.category}>
                <td>{check.label}</td>
                <td className="rg-nowrap">
                  {check.status === 'evaluated' ? (
                    <Lozenge appearance={check.findingCount > 0 ? 'removed' : 'success'}>
                      {check.findingCount > 0 ? `${check.findingCount} found` : 'None found'}
                    </Lozenge>
                  ) : (
                    <Lozenge>Not evaluated</Lozenge>
                  )}
                </td>
                <td className="rg-subtle">{check.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}

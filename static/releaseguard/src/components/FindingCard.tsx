import React, { useState } from 'react';
import type { RiskFinding } from '../types/contracts';
import { severityAppearance, severityLabel } from '../utils/format';
import { ActionButtons } from './ActionButtons';
import { EvidenceLink, Lozenge } from './common';

/**
 * One risk finding: what is wrong, why, how many points it adds, the Jira
 * evidence behind it, and what to do about it. Expandable to keep long lists
 * scannable.
 */
export function FindingCard({ finding, defaultOpen = false }: { finding: RiskFinding; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <article className={`rg-finding rg-finding--${finding.severity}`}>
      <button type="button" className="rg-finding__header" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Lozenge appearance={severityAppearance[finding.severity]}>{severityLabel[finding.severity]}</Lozenge>
        <span className="rg-finding__title">{finding.title}</span>
        <span className="rg-finding__points">+{finding.riskPoints}</span>
        <span className="rg-chevron" aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="rg-finding__body">
          <p>{finding.description}</p>
          <dl className="rg-dl">
            <dt>Evidence</dt>
            <dd>
              <EvidenceLink path={finding.source.path}>{finding.source.title}</EvidenceLink>
              {finding.relatedEvidence.length > 0 && (
                <ul className="rg-inline-list">
                  {finding.relatedEvidence.map((evidence) => (
                    <li key={evidence.externalId}>
                      <EvidenceLink path={evidence.path}>{evidence.title}</EvidenceLink>
                    </li>
                  ))}
                </ul>
              )}
            </dd>
            <dt>Owner</dt>
            <dd>{finding.owner?.displayName ?? <span className="rg-subtle">Unassigned</span>}</dd>
            <dt>Recommendation</dt>
            <dd>{finding.recommendation}</dd>
            <dt>Actions</dt>
            <dd>
              <ActionButtons finding={finding} />
            </dd>
          </dl>
        </div>
      )}
    </article>
  );
}

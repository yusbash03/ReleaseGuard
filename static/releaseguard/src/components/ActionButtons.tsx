import React from 'react';
import { findCompletedExecution, useActionsContext } from '../hooks/useActions';
import type { RemediationActionType, RiskFinding } from '../types/contracts';
import { EvidenceLink } from './common';

const LABELS: Record<RemediationActionType, (finding: RiskFinding) => string> = {
  add_comment: (f) => `Comment on ${f.source.externalId}`,
  create_remediation_issue: () => 'Create remediation issue',
};

/**
 * Remediation action buttons for one finding. Each opens a confirmation
 * dialog; nothing changes in Jira until the user confirms. Buttons are
 * replaced by a link once the action has been done, and hidden when the user
 * lacks the Jira permission.
 */
export function ActionButtons({ finding }: { finding: RiskFinding }) {
  const actions = useActionsContext();
  if (!actions || actions.availability.status !== 'success') return null;
  const { permissions } = actions.availability.data;

  const allowed: Record<RemediationActionType, boolean> = {
    add_comment: permissions.addComments,
    create_remediation_issue: permissions.createIssues,
  };

  const types: RemediationActionType[] = ['add_comment', 'create_remediation_issue'];
  const visible = types.filter((type) => allowed[type]);
  if (visible.length === 0) {
    return <p className="rg-subtle">You don’t have Jira permission to comment on or create issues in this project.</p>;
  }

  return (
    <div className="rg-inline">
      {visible.map((type) => {
        const done = findCompletedExecution(actions.availability, finding.id, type);
        if (done?.result) {
          return (
            <span key={type} className="rg-done">
              ✓ {type === 'add_comment' ? 'Commented' : 'Created'}:{' '}
              <EvidenceLink path={done.result.path}>{done.result.issueKey}</EvidenceLink>
            </span>
          );
        }
        return (
          <button key={type} type="button" className="rg-button rg-button--default" onClick={() => actions.request(finding, type)}>
            {LABELS[type](finding)}
          </button>
        );
      })}
    </div>
  );
}

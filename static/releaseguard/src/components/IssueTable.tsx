import React from 'react';
import type { IssueSummary } from '../types/contracts';
import { formatDate, statusCategoryAppearance } from '../utils/format';
import { EvidenceLink, Lozenge } from './common';

/** Read-only table of Jira issues, each linking back to Jira. */
export function IssueTable({ issues }: { issues: IssueSummary[] }) {
  return (
    <div className="rg-table-wrap">
      <table className="rg-table">
        <thead>
          <tr>
            <th>Key</th>
            <th>Summary</th>
            <th>Type</th>
            <th>Priority</th>
            <th>Status</th>
            <th>Due</th>
            <th>Assignee</th>
          </tr>
        </thead>
        <tbody>
          {issues.map((issue) => (
            <tr key={issue.id}>
              <td className="rg-nowrap">
                <EvidenceLink path={issue.path}>{issue.key}</EvidenceLink>
              </td>
              <td>{issue.summary}</td>
              <td>{issue.issueType}</td>
              <td>{issue.priority ?? '—'}</td>
              <td>
                <Lozenge appearance={statusCategoryAppearance[issue.statusCategory]}>{issue.status}</Lozenge>
              </td>
              <td className="rg-nowrap">{formatDate(issue.dueDate)}</td>
              <td>{issue.assignee?.displayName ?? <span className="rg-subtle">Unassigned</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

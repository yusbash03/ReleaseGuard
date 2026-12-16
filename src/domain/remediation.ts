import type { RemediationActionType, ReleaseSummary, RiskFinding } from '../shared/contracts';

/**
 * Pure builders for the text of remediation actions.
 *
 * The same functions produce the preview the user confirms AND the content
 * that is written to Jira, so what the user approves is exactly what is sent.
 * All text is derived from the finding; nothing is invented.
 */

/** Label added to every issue ReleaseGuard creates, so they are easy to find. */
export const REMEDIATION_LABEL = 'releaseguard';

/** Jira's summary field is limited to 255 characters. */
const MAX_SUMMARY_LENGTH = 255;

export interface RemediationContent {
  targetIssueKey: string;
  newIssueSummary: string | null;
  paragraphs: string[];
}

export function buildRemediationContent(
  actionType: RemediationActionType,
  finding: RiskFinding,
  release: ReleaseSummary,
  analysisVersion: string
): RemediationContent {
  const related = finding.relatedEvidence.map((e) => e.externalId);
  const evidenceLine = related.length > 0 ? `Related issues: ${related.join(', ')}.` : '';
  const scoreLine = `This finding adds ${finding.riskPoints} points to the release risk score (rules ${analysisVersion}).`;

  const clean = (paragraphs: string[]): string[] => paragraphs.filter((text) => text.trim().length > 0);

  if (actionType === 'add_comment') {
    return {
      targetIssueKey: finding.source.externalId,
      newIssueSummary: null,
      paragraphs: clean([
        `ReleaseGuard AI flagged this issue as a risk to release ${release.name}: ${finding.title}.`,
        finding.description,
        evidenceLine,
        `Recommended action: ${finding.recommendation}`,
        scoreLine,
      ]),
    };
  }

  const summary = `Resolve release risk for ${release.name}: ${finding.title}`;
  return {
    targetIssueKey: finding.source.externalId,
    newIssueSummary: summary.length > MAX_SUMMARY_LENGTH ? `${summary.slice(0, MAX_SUMMARY_LENGTH - 1)}…` : summary,
    paragraphs: clean([
      `Created by ReleaseGuard AI from a release risk finding on ${finding.source.externalId} in release ${release.name}.`,
      `Finding: ${finding.description}`,
      evidenceLine,
      `Recommended action: ${finding.recommendation}`,
      finding.owner ? `Suggested owner: ${finding.owner.displayName} (assignee of ${finding.source.externalId}).` : '',
      scoreLine,
    ]),
  };
}

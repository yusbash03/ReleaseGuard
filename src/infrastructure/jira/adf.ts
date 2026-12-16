/**
 * Atlassian Document Format (ADF) helpers.
 *
 * Jira REST API v3 requires rich-text fields (comment bodies, issue
 * descriptions) as ADF JSON, not plain strings. We only ever send plain
 * paragraphs of text, which keeps output predictable and avoids injecting
 * markup from issue summaries.
 */

export interface AdfDocument {
  type: 'doc';
  version: 1;
  content: Array<{ type: 'paragraph'; content: Array<{ type: 'text'; text: string }> }>;
}

/** Builds an ADF document with one paragraph per (non-empty) string. */
export function paragraphsToAdf(paragraphs: ReadonlyArray<string>): AdfDocument {
  return {
    type: 'doc',
    version: 1,
    content: paragraphs
      .filter((text) => text.trim().length > 0)
      .map((text) => ({ type: 'paragraph' as const, content: [{ type: 'text' as const, text }] })),
  };
}

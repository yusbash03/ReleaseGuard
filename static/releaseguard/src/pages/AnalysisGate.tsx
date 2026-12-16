import React from 'react';
import type { AsyncState } from '../hooks/useAsync';
import type { ReleaseAnalysis } from '../types/contracts';
import { EmptyState, ErrorBanner, Spinner } from '../components/common';

/**
 * Renders the right state for pages that need an analysis result:
 * not-yet-run, running, failed, or the page content itself.
 */
export function AnalysisGate({
  analysis,
  onAnalyze,
  children,
}: {
  analysis: AsyncState<ReleaseAnalysis>;
  onAnalyze: () => void;
  children: (analysis: ReleaseAnalysis) => React.ReactNode;
}) {
  if (analysis.status === 'loading') {
    return <Spinner label="Analysing release: reading issues, priorities, due dates and dependencies from Jira…" />;
  }
  if (analysis.status === 'error') {
    return <ErrorBanner error={analysis.error} onRetry={onAnalyze} />;
  }
  if (analysis.status === 'idle') {
    return (
      <EmptyState
        title="This release hasn’t been analysed yet"
        action={
          <button type="button" className="rg-button rg-button--primary" onClick={onAnalyze}>
            Analyze release
          </button>
        }
      >
        ReleaseGuard reads the release’s issues from Jira and scores its risk using transparent, deterministic rules.
      </EmptyState>
    );
  }
  return <>{children(analysis.data)}</>;
}

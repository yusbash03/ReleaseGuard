import { useEffect, useState } from 'react';
import { api } from '../services/api';
import { useAction, useAsync } from './useAsync';

/**
 * All ReleaseGuard page state in one place, so page components only render.
 *
 * Flow:
 *   1. Load the current project and its releases.
 *   2. Pre-select the first unreleased release (or the first one).
 *   3. When a release is selected, load its issues and analysis history.
 *   4. `analyze()` runs the backend risk analysis, then refreshes history.
 */
export function useReleaseGuard() {
  const project = useAsync('project', api.getProject);
  const releases = useAsync('releases', api.listReleases);
  const [selectedReleaseId, setSelectedReleaseId] = useState<string | null>(null);

  // Pre-select a release once the list arrives.
  useEffect(() => {
    if (releases.status === 'success' && selectedReleaseId === null && releases.data.length > 0) {
      const preferred = releases.data.find((r) => r.status === 'unreleased') ?? releases.data[0];
      setSelectedReleaseId(preferred ? preferred.id : null);
    }
  }, [releases, selectedReleaseId]);

  const details = useAsync(selectedReleaseId, () => api.getReleaseDetails(selectedReleaseId as string));
  const history = useAsync(selectedReleaseId, () => api.getAnalysisHistory(selectedReleaseId as string));
  const analysis = useAction(api.analyzeRelease);

  // A previous release's analysis must never be shown for a new selection.
  const resetAnalysis = analysis.reset;
  useEffect(() => {
    resetAnalysis();
  }, [selectedReleaseId, resetAnalysis]);

  const selectedRelease =
    releases.status === 'success' ? releases.data.find((r) => r.id === selectedReleaseId) ?? null : null;

  const analyze = async (): Promise<void> => {
    if (!selectedReleaseId) return;
    const result = await analysis.execute(selectedReleaseId);
    if (result) {
      history.reload();
    }
  };

  return {
    project,
    releases,
    selectedRelease,
    selectReleaseId: setSelectedReleaseId,
    details,
    history,
    analysis: analysis.state,
    analyze,
  };
}

export type ReleaseGuardState = ReturnType<typeof useReleaseGuard>;

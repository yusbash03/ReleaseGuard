import React, { useEffect, useState } from 'react';
import { EmptyState, ErrorBanner, Lozenge, Spinner } from './components/common';
import { ConfirmActionDialog } from './components/ConfirmActionDialog';
import { ActionsContext, useActions } from './hooks/useActions';
import { useReleaseGuard } from './hooks/useReleaseGuard';
import { askReleaseGuardAgent, isRovoEnabled } from './services/api';
import { ActivityPage } from './pages/ActivityPage';
import { AnalysisGate } from './pages/AnalysisGate';
import { DependenciesPage } from './pages/DependenciesPage';
import { OverviewPage } from './pages/OverviewPage';
import { RecommendationsPage } from './pages/RecommendationsPage';
import { ReleasesPage } from './pages/ReleasesPage';
import { RiskPage } from './pages/RiskPage';
import { classificationAppearance, classificationLabel, releaseStatusLabel } from './utils/format';
import './styles/app.css';

/**
 * Only tabs with working features are listed. "Decisions & Evidence"
 * (Confluence) and "Settings" will be added when those features exist,
 * rather than showing empty placeholders.
 */
const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'releases', label: 'Releases' },
  { id: 'risk', label: 'Risk analysis' },
  { id: 'dependencies', label: 'Dependencies' },
  { id: 'recommendations', label: 'Recommendations' },
  { id: 'activity', label: 'Activity' },
] as const;
type TabId = (typeof TABS)[number]['id'];

/** ReleaseGuard AI project page. Layout and navigation only; state lives in useReleaseGuard. */
function App(): JSX.Element {
  const rg = useReleaseGuard();
  // Show "Ask ReleaseGuard AI in Rovo" only on sites where Rovo is enabled.
  const [rovoEnabled, setRovoEnabled] = useState(false);
  useEffect(() => {
    let active = true;
    isRovoEnabled().then((enabled) => active && setRovoEnabled(enabled));
    return () => {
      active = false;
    };
  }, []);
  const actions = useActions(rg.selectedRelease?.id ?? null);
  const [tab, setTab] = useState<TabId>('overview');

  const header = (
    <header className="rg-header">
      <div>
        <h1>ReleaseGuard AI</h1>
        <p className="rg-subtle">
          {rg.project.status === 'success' ? `${rg.project.data.name} (${rg.project.data.key}) · ` : ''}Know before you release.
        </p>
      </div>
    </header>
  );

  // --- Page-level states: loading, errors, no releases --------------------
  if (rg.project.status === 'error' || rg.releases.status === 'error') {
    const error = rg.project.status === 'error' ? rg.project.error : rg.releases.status === 'error' ? rg.releases.error : null;
    return (
      <main className="rg-app">
        {header}
        {error && (
          <ErrorBanner
            error={error}
            onRetry={() => {
              rg.project.reload();
              rg.releases.reload();
            }}
          />
        )}
      </main>
    );
  }
  if (rg.releases.status !== 'success') {
    return (
      <main className="rg-app">
        {header}
        <Spinner label="Loading project releases from Jira…" />
      </main>
    );
  }
  if (rg.releases.data.length === 0) {
    return (
      <main className="rg-app">
        {header}
        <EmptyState title="This project has no releases">
          ReleaseGuard analyses Jira releases (versions). Create one from the project’s Releases page in Jira, set it as the Fix
          version on the issues you plan to ship, then reload this page.
        </EmptyState>
      </main>
    );
  }

  const analysis = rg.analysis;
  const analyzing = analysis.status === 'loading';

  return (
    <ActionsContext.Provider value={actions}>
    <main className="rg-app">
      {header}
      <ConfirmActionDialog />

      <div className="rg-toolbar">
        <label className="rg-field">
          <span>Release</span>
          <select
            value={rg.selectedRelease?.id ?? ''}
            onChange={(event) => rg.selectReleaseId(event.target.value)}
            disabled={analyzing}
          >
            {rg.releases.data.map((release) => (
              <option key={release.id} value={release.id}>
                {release.name} ({releaseStatusLabel[release.status]}
                {release.releaseDate ? `, ${release.releaseDate}` : ''})
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="rg-button rg-button--primary" onClick={rg.analyze} disabled={analyzing || !rg.selectedRelease}>
          {analyzing ? 'Analysing…' : analysis.status === 'success' ? 'Re-analyze release' : 'Analyze release'}
        </button>
        {rovoEnabled && rg.selectedRelease && rg.project.status === 'success' && (
          <button
            type="button"
            className="rg-button"
            onClick={() => {
              const release = rg.selectedRelease;
              if (release && rg.project.status === 'success') {
                askReleaseGuardAgent(rg.project.data.key, release.name).catch((error) => console.error('Could not open Rovo', error));
              }
            }}
          >
            Ask ReleaseGuard AI in Rovo
          </button>
        )}
        {analysis.status === 'success' && (
          <Lozenge appearance={classificationAppearance[analysis.data.riskClassification]}>
            {analysis.data.riskScore} · {classificationLabel[analysis.data.riskClassification]}
          </Lozenge>
        )}
        {analysis.status !== 'success' && rg.history.status === 'success' && rg.history.data[0] && (
          <span className="rg-subtle">
            Last analysed score: {rg.history.data[0].riskScore}. Analyze again for current findings.
          </span>
        )}
      </div>

      <nav className="rg-tabs" role="tablist" aria-label="ReleaseGuard sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`rg-tab ${tab === t.id ? 'is-active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <div className="rg-content" role="tabpanel">
        {tab === 'releases' && (
          <ReleasesPage
            releases={rg.releases.data}
            selectedRelease={rg.selectedRelease}
            onSelect={rg.selectReleaseId}
            details={rg.details}
            onRetryDetails={rg.details.reload}
          />
        )}
        {tab === 'activity' && (
          <ActivityPage
            history={rg.history}
            onRetry={rg.history.reload}
            actions={actions.availability}
            onRetryActions={actions.availability.reload}
          />
        )}
        {(tab === 'overview' || tab === 'risk' || tab === 'dependencies' || tab === 'recommendations') && (
          <AnalysisGate analysis={analysis} onAnalyze={rg.analyze}>
            {(data) =>
              tab === 'overview' ? (
                <OverviewPage analysis={data} onNavigate={(id) => setTab(id as TabId)} />
              ) : tab === 'risk' ? (
                <RiskPage analysis={data} />
              ) : tab === 'dependencies' ? (
                <DependenciesPage analysis={data} />
              ) : (
                <RecommendationsPage analysis={data} />
              )
            }
          </AnalysisGate>
        )}
      </div>
    </main>
    </ActionsContext.Provider>
  );
}

export default App;

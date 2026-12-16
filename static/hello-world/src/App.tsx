import React, { useEffect, useState } from 'react';
import { fetchHealth } from './api/healthApi';
import type { HealthResponse } from './types/health';
import './App.css';

/**
 * The three states the backend connection check can be in.
 * Modelling this as one value (instead of separate `loading` and `error`
 * flags) makes impossible combinations, like "loading AND failed", impossible.
 */
type ConnectionState =
  | { status: 'loading' }
  | { status: 'connected'; health: HealthResponse }
  | { status: 'failed'; errorMessage: string };

/**
 * ReleaseGuard AI project page.
 *
 * On first render it asks the backend for a health check and shows whether
 * the frontend could reach it. The release health, risk and dependency cards
 * are placeholders that later features will fill in.
 */
function App(): JSX.Element {
  const [connection, setConnection] = useState<ConnectionState>({ status: 'loading' });

  useEffect(() => {
    // `isActive` stops us updating state if the component unmounts before the
    // request finishes (React warns about that in development).
    let isActive = true;

    fetchHealth()
      .then((health) => {
        if (isActive) {
          setConnection({ status: 'connected', health });
        }
      })
      .catch((err: unknown) => {
        console.error('Backend connection failed:', err);
        if (isActive) {
          setConnection({
            status: 'failed',
            errorMessage: 'Unable to connect to ReleaseGuard backend.',
          });
        }
      });

    return () => {
      isActive = false;
    };
  }, []);

  // Text shown in the status card for each connection state.
  const statusTitle = {
    loading: 'Connecting...',
    connected: 'Operational',
    failed: 'Connection failed',
  }[connection.status];

  const statusDetail =
    connection.status === 'loading'
      ? 'Checking backend connectivity'
      : connection.status === 'connected'
        ? connection.health.message
        : connection.errorMessage;

  const indicatorLabel = {
    loading: 'CHECKING',
    connected: 'CONNECTED',
    failed: 'OFFLINE',
  }[connection.status];

  return (
    <main className="releaseguard">
      <header className="rg-header">
        <div className="rg-brand">
          <div className="rg-logo">R</div>
          <div>
            <h1>ReleaseGuard by Yusuf</h1>
            <p>AI-powered delivery assurance</p>
          </div>
        </div>
        <span className="rg-version">v0.1.0</span>
      </header>

      <section className="rg-welcome">
        <span className="rg-eyebrow">DELIVERY INTELLIGENCE</span>
        <h2>Know before you release.</h2>
        <p>
          Understand your release health, identify delivery
          risks and make more confident release decisions.
        </p>
      </section>

      <section className="rg-status">
        <div>
          <span className="rg-label">APPLICATION STATUS</span>
          <h3>{statusTitle}</h3>
          <p>{statusDetail}</p>
        </div>

        <span className={`rg-indicator ${connection.status === 'connected' ? 'online' : ''}`}>
          {indicatorLabel}
        </span>
      </section>

      <section className="rg-grid">
        <article className="rg-card">
          <span className="rg-label">RELEASE HEALTH</span>
          <h3>Not analysed</h3>
          <p>Your release intelligence will appear here.</p>
        </article>

        <article className="rg-card">
          <span className="rg-label">ACTIVE RISKS</span>
          <h3>—</h3>
          <p>Potential delivery blockers will appear here.</p>
        </article>

        <article className="rg-card">
          <span className="rg-label">DEPENDENCIES</span>
          <h3>—</h3>
          <p>Connected work and dependencies will appear here.</p>
        </article>
      </section>

      <footer className="rg-footer">
        <span>ReleaseGuard AI</span>
        <span>
          {connection.status === 'connected'
            ? `Backend checked: ${new Date(connection.health.timestamp).toLocaleTimeString()}`
            : 'Waiting for backend'}
        </span>
      </footer>
    </main>
  );
}

export default App;

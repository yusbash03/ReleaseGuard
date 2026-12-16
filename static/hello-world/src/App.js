
import React, { useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import './App.css';

function App() {
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    invoke('getHealth')
      .then((result) => {
        setHealth(result);
      })
      .catch((err) => {
        console.error('Backend connection failed:', err);
        setError('Unable to connect to ReleaseGuard backend.');
      })
      .finally(() => setLoading(false));
  }, []);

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
          <h3>
            {loading
              ? 'Connecting...'
              : error
                ? 'Connection failed'
                : 'Operational'}
          </h3>
          <p>
            {loading
              ? 'Checking backend connectivity'
              : error || health?.message}
          </p>
        </div>

        <span className={`rg-indicator ${health?.success ? 'online' : ''}`}>
          {loading ? 'CHECKING' : health?.success ? 'CONNECTED' : 'OFFLINE'}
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
          {health?.timestamp
            ? `Backend checked: ${new Date(health.timestamp).toLocaleTimeString()}`
            : 'Waiting for backend'}
        </span>
      </footer>
    </main>
  );
}

export default App;






// import React, { useEffect, useState } from 'react';
// import { events, invoke } from '@forge/bridge';

// function App() {
//   const [data, setData] = useState(null);

//   const handleFetchSuccess = (data) => {
//     setData(data);
//     if (data.length === 0) {
//       throw new Error('No labels returned');
//     }
//   };
//   const handleFetchError = () => {
//     console.error('Failed to get label');
//   };

//   useEffect(() => {
//     const fetchLabels = async () => invoke('fetchLabels');
//     fetchLabels().then(handleFetchSuccess).catch(handleFetchError);
//     const subscribeForIssueChangedEvent = () =>
//       events.on('JIRA_ISSUE_CHANGED', () => {
//         fetchLabels().then(handleFetchSuccess).catch(handleFetchError);
//       });
//     const subscription = subscribeForIssueChangedEvent();

//     return () => {
//       subscription.then((subscription) => subscription.unsubscribe());
//     };
//   }, []);

//   if (!data) {
//     return <div>Loading...</div>;
//   }
//   const labels = data.map((label) => <div>{label}</div>);
//   return (
//     <div>
//       <span>Issue labels:</span>
//       <div>{labels}</div>
//     </div>
//   );
// }

// export default App;

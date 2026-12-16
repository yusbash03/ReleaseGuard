import React from 'react';
import ReactDOM from 'react-dom';
import App from './App';

// Atlassian's CSS reset gives the page the same base typography and spacing
// as the rest of Jira.
import '@atlaskit/css-reset';

// `public/index.html` always contains <div id="root">. The non-null assertion
// (`!`) tells TypeScript we know the element exists.
const rootElement = document.getElementById('root')!;

// React 16 rendering API (ReactDOM.createRoot only exists from React 18).
ReactDOM.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
  rootElement
);

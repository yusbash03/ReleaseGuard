import React from 'react';
import type { ApiError } from '../services/api';
import { openInProduct } from '../services/api';
import type { Appearance } from '../utils/format';

/**
 * Small presentational building blocks styled after the Atlassian Design
 * System (see styles/app.css). They hold no business logic.
 */

export function Lozenge({ appearance = 'default', children }: { appearance?: Appearance; children: React.ReactNode }) {
  return <span className={`rg-lozenge rg-lozenge--${appearance}`}>{children}</span>;
}

export function Spinner({ label }: { label: string }) {
  return (
    <div className="rg-state" role="status" aria-live="polite">
      <span className="rg-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="rg-empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

/** Section message in the style of Atlaskit's SectionMessage. */
export function Banner({
  appearance,
  title,
  children,
  action,
}: {
  appearance: 'info' | 'warning' | 'error' | 'success';
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className={`rg-banner rg-banner--${appearance}`} role={appearance === 'error' ? 'alert' : 'status'}>
      <strong>{title}</strong>
      {children && <div>{children}</div>}
      {action && <div className="rg-banner__action">{action}</div>}
    </div>
  );
}

/** Explains an ApiError in plain language, with a retry button where it helps. */
export function ErrorBanner({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  const titles: Partial<Record<ApiError['code'], string>> = {
    PERMISSION_DENIED: 'You don’t have access to this',
    NOT_FOUND: 'Not found',
    RATE_LIMITED: 'Jira is busy',
    NO_PROJECT_CONTEXT: 'Open ReleaseGuard from a project',
    INVALID_INPUT: 'Invalid request',
    CONFLICT: 'Not done',
  };
  const retryable = error.code !== 'PERMISSION_DENIED' && error.code !== 'NO_PROJECT_CONTEXT' && error.code !== 'INVALID_INPUT' && error.code !== 'CONFLICT';
  return (
    <Banner
      appearance={error.code === 'PERMISSION_DENIED' ? 'warning' : 'error'}
      title={titles[error.code] ?? 'Something went wrong'}
      action={
        retryable && onRetry ? (
          <button type="button" className="rg-button rg-button--subtle" onClick={onRetry}>
            Try again
          </button>
        ) : undefined
      }
    >
      {error.message}
    </Banner>
  );
}

/** A link to a Jira issue or Confluence page that opens in a new tab. */
/**
 * A link to evidence: a Jira path such as "/browse/RD-1", or the absolute URL
 * of a pull request in a connected tool. Evidence without a link (e.g. a pull
 * request the tool gave no URL for) is shown as plain text.
 */
export function EvidenceLink({ path, children }: { path: string; children: React.ReactNode }) {
  if (!path) {
    return <span>{children}</span>;
  }
  return (
    <button
      type="button"
      className="rg-link"
      onClick={() => {
        openInProduct(path).catch((error) => console.error('Could not open link', error));
      }}
    >
      {children}
    </button>
  );
}

export function Panel({ title, actions, children }: { title?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rg-panel">
      {(title || actions) && (
        <header className="rg-panel__header">
          {title && <h3>{title}</h3>}
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export function Metric({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="rg-metric">
      <span className="rg-metric__label">{label}</span>
      <span className="rg-metric__value">{value}</span>
      {hint && <span className="rg-metric__hint">{hint}</span>}
    </div>
  );
}

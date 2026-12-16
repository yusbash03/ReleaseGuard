import type {
  ReadinessStatus,
  ReleaseStatus,
  RiskClassification,
  Severity,
  StatusCategory,
} from '../types/contracts';

/**
 * Display helpers: map contract values to labels and lozenge appearances.
 * Presentation only; no business rules live here.
 */

export type Appearance = 'default' | 'success' | 'moved' | 'removed' | 'inprogress' | 'new';

export const classificationLabel: Record<RiskClassification, string> = {
  low: 'Low risk',
  moderate: 'Moderate risk',
  high: 'High risk',
  critical: 'Critical risk',
};

export const classificationAppearance: Record<RiskClassification, Appearance> = {
  low: 'success',
  moderate: 'moved',
  high: 'removed',
  critical: 'removed',
};

export const readinessLabel: Record<ReadinessStatus, string> = {
  ready: 'Ready to release',
  at_risk: 'At risk',
  not_ready: 'Not ready',
};

export const readinessAppearance: Record<ReadinessStatus, Appearance> = {
  ready: 'success',
  at_risk: 'moved',
  not_ready: 'removed',
};

export const severityLabel: Record<Severity, string> = { critical: 'Critical', high: 'High', medium: 'Medium', low: 'Low' };

export const severityAppearance: Record<Severity, Appearance> = {
  critical: 'removed',
  high: 'removed',
  medium: 'moved',
  low: 'default',
};

export const releaseStatusLabel: Record<ReleaseStatus, string> = {
  unreleased: 'Unreleased',
  released: 'Released',
  archived: 'Archived',
};

export const releaseStatusAppearance: Record<ReleaseStatus, Appearance> = {
  unreleased: 'inprogress',
  released: 'success',
  archived: 'default',
};

export const statusCategoryAppearance: Record<StatusCategory, Appearance> = {
  new: 'default',
  indeterminate: 'inprogress',
  done: 'success',
  unknown: 'default',
};

/** Formats YYYY-MM-DD (Jira date) without timezone shifts, e.g. "20 Dec 2026". */
export function formatDate(date: string | null): string {
  if (!date) return '—';
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month || !day) return date;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Formats an ISO timestamp in the user's locale and timezone. */
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/** "+10", "-5" or "no change". */
export function formatDelta(current: number, previous: number): string {
  const delta = current - previous;
  if (delta === 0) return 'no change';
  return delta > 0 ? `+${delta}` : String(delta);
}

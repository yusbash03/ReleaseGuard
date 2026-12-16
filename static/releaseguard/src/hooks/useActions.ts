import { createContext, useCallback, useContext, useState } from 'react';
import { ApiError, api } from '../services/api';
import type { ActionExecution, ActionPreview, RemediationActionType, RiskFinding } from '../types/contracts';
import { useAsync, type AsyncState } from './useAsync';

/**
 * State for remediation actions on the selected release:
 *   availability (permissions + history) -> request (opens dialog and loads
 *   the server-built preview) -> confirm (executes) -> result.
 *
 * The dialog shows the exact text the backend will write; nothing is sent to
 * Jira until the user clicks Confirm.
 */

export type DialogState =
  | { step: 'closed' }
  | { step: 'previewing'; finding: RiskFinding; actionType: RemediationActionType }
  | { step: 'ready'; finding: RiskFinding; preview: ActionPreview }
  | { step: 'executing'; finding: RiskFinding; preview: ActionPreview }
  | { step: 'done'; finding: RiskFinding; execution: ActionExecution }
  | { step: 'error'; finding: RiskFinding; error: ApiError };

export function useActions(releaseId: string | null) {
  const availability = useAsync(releaseId, () => api.getActionAvailability(releaseId as string));
  const [dialog, setDialog] = useState<DialogState>({ step: 'closed' });

  const request = useCallback(
    (finding: RiskFinding, actionType: RemediationActionType) => {
      if (!releaseId) return;
      setDialog({ step: 'previewing', finding, actionType });
      api
        .previewAction(releaseId, finding.id, actionType)
        .then((preview) => setDialog({ step: 'ready', finding, preview }))
        .catch((error: unknown) => setDialog({ step: 'error', finding, error: asApiError(error) }));
    },
    [releaseId]
  );

  const confirm = useCallback(() => {
    if (dialog.step !== 'ready' || !releaseId) return;
    const { finding, preview } = dialog;
    setDialog({ step: 'executing', finding, preview });
    api
      .executeAction(releaseId, preview.findingId, preview.actionType)
      .then((execution) => setDialog({ step: 'done', finding, execution }))
      .catch((error: unknown) => setDialog({ step: 'error', finding, error: asApiError(error) }))
      // Refresh history either way: failures are recorded too.
      .finally(() => availability.reload());
  }, [dialog, releaseId, availability]);

  const close = useCallback(() => setDialog({ step: 'closed' }), []);

  return { availability, dialog, request, confirm, close };
}

function asApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError('INTERNAL_ERROR', 'Something went wrong. Please try again.');
}

export type ActionsState = ReturnType<typeof useActions>;

/** Lets deeply nested components (finding cards) reach the actions without prop drilling. */
export const ActionsContext = createContext<ActionsState | null>(null);

export function useActionsContext(): ActionsState | null {
  return useContext(ActionsContext);
}

/** The most recent successful (or partial) execution of an action for a finding, if any. */
export function findCompletedExecution(
  availability: AsyncState<{ executions: ActionExecution[] }>,
  findingId: string,
  actionType: RemediationActionType
): ActionExecution | undefined {
  if (availability.status !== 'success') return undefined;
  return availability.data.executions.find(
    (e) => e.findingId === findingId && e.actionType === actionType && e.status !== 'failed'
  );
}

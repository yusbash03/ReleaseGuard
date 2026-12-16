import React, { useEffect, useRef } from 'react';
import { useActionsContext } from '../hooks/useActions';
import { Banner, ErrorBanner, EvidenceLink, Spinner } from './common';

/**
 * Confirmation dialog for remediation actions (styled like Atlaskit Modal).
 * Shows the exact text the backend will write to Jira, as built by the
 * server, and only executes on an explicit "Confirm".
 */
export function ConfirmActionDialog() {
  const actions = useActionsContext();
  const dialogRef = useRef<HTMLDivElement>(null);
  const dialog = actions?.dialog;
  const open = dialog !== undefined && dialog.step !== 'closed';

  // Move focus into the dialog when it opens, and close on Escape (unless executing).
  useEffect(() => {
    if (!open) return;
    dialogRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dialog?.step !== 'executing') actions?.close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, dialog, actions]);

  if (!actions || !dialog || dialog.step === 'closed') return null;

  const preview = dialog.step === 'ready' || dialog.step === 'executing' ? dialog.preview : null;
  const isComment = preview?.actionType === 'add_comment' || (dialog.step === 'previewing' && dialog.actionType === 'add_comment');
  const title = dialog.step === 'done' ? 'Action result' : isComment ? 'Add comment in Jira?' : 'Create remediation issue in Jira?';

  return (
    <div className="rg-modal-backdrop">
      <div className="rg-modal" role="dialog" aria-modal="true" aria-labelledby="rg-modal-title" tabIndex={-1} ref={dialogRef}>
        <h2 id="rg-modal-title">{title}</h2>

        <div className="rg-modal__body">
          {dialog.step === 'previewing' && <Spinner label="Re-checking the finding against Jira and preparing the change…" />}

          {preview && (
            <>
              <p>
                {preview.actionType === 'add_comment' ? (
                  <>
                    This comment will be added to <strong>{preview.targetIssueKey}</strong> as you:
                  </>
                ) : (
                  <>
                    A new issue will be created in this project as you, added to the release, labelled <code>releaseguard</code> and
                    linked to <strong>{preview.targetIssueKey}</strong>:
                  </>
                )}
              </p>
              <div className="rg-preview">
                {preview.newIssueSummary && <p className="rg-preview__summary">{preview.newIssueSummary}</p>}
                {preview.paragraphs.map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
            </>
          )}

          {dialog.step === 'done' && (
            <Banner
              appearance={dialog.execution.status === 'succeeded' ? 'success' : dialog.execution.status === 'partially_succeeded' ? 'warning' : 'error'}
              title={
                dialog.execution.status === 'succeeded'
                  ? 'Done, and confirmed in Jira'
                  : dialog.execution.status === 'partially_succeeded'
                    ? 'Partly done'
                    : 'The change was not made'
              }
            >
              {dialog.execution.result ? (
                <>
                  {dialog.execution.result.detail}{' '}
                  <EvidenceLink path={dialog.execution.result.path}>Open {dialog.execution.result.issueKey}</EvidenceLink>
                </>
              ) : (
                dialog.execution.errorMessage
              )}
            </Banner>
          )}

          {dialog.step === 'error' && <ErrorBanner error={dialog.error} />}
        </div>

        <div className="rg-modal__footer">
          {dialog.step === 'ready' || dialog.step === 'executing' ? (
            <>
              <button type="button" className="rg-button rg-button--subtle" onClick={actions.close} disabled={dialog.step === 'executing'}>
                Cancel
              </button>
              <button type="button" className="rg-button rg-button--primary" onClick={actions.confirm} disabled={dialog.step === 'executing'}>
                {dialog.step === 'executing' ? 'Working…' : 'Confirm'}
              </button>
            </>
          ) : (
            <button type="button" className="rg-button rg-button--primary" onClick={actions.close} disabled={dialog.step === 'previewing'}>
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

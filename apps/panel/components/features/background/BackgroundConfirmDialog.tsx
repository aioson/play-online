'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '../../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../../ui/dialog.js';

// play-vivo Phase 1 (CAP-pv-system-tasks) — the confirmation modal of the
// background work screens. The title names the action and the object, one
// line states the consequence, the confirm button carries the verb and cancel
// sits beside it (status-change-confirmation). The confirm only arms a moment
// after the modal opens, so the second click of a double click on the row
// button cannot land on it; once fired it stays disarmed until the owner
// closes the modal. Escape and the backdrop cancel through the Dialog.

/** How long the confirm button stays disarmed after the modal opens. */
export const CONFIRM_ARM_DELAY_MS = 400;

export interface ConfirmDialogState {
  armed: boolean;
  pending: boolean;
}

export type ConfirmBlockReason = 'not_armed' | 'pending';

/**
 * The guard of the confirm path, apart from the markup so both paths of the
 * modal are provable: confirm acts only when armed and idle, exactly once.
 */
export function confirmBackgroundAction(
  state: ConfirmDialogState,
  onConfirm: () => void,
): { allowed: boolean; blockedBy: ConfirmBlockReason | null } {
  if (state.pending) return { allowed: false, blockedBy: 'pending' };
  if (!state.armed) return { allowed: false, blockedBy: 'not_armed' };
  onConfirm();
  return { allowed: true, blockedBy: null };
}

export interface ConfirmDialogHandlers {
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Cancel only closes — it never touches `onConfirm` — and confirm goes
 * through the guard. While the action is in flight, neither acts.
 */
export function confirmDialogActions(handlers: ConfirmDialogHandlers, state: ConfirmDialogState) {
  return {
    cancel: () => {
      if (!state.pending) handlers.onCancel();
    },
    confirm: () => confirmBackgroundAction(state, handlers.onConfirm),
  };
}

export interface BackgroundConfirmDialogProps {
  open: boolean;
  /** Names the action and the object: "Pausar retentativa de certificado?". */
  title: string;
  /** What happens, and whether it can be undone. */
  consequence: ReactNode;
  /** The verb: "Pausar tarefa". */
  confirmLabel: string;
  /** Destructive styling for actions that stop or remove something. */
  destructive?: boolean;
  pending?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  /** Test seam; production keeps the default. */
  armDelayMs?: number;
}

export function BackgroundConfirmDialog({
  open,
  title,
  consequence,
  confirmLabel,
  destructive = false,
  pending = false,
  onCancel,
  onConfirm,
  armDelayMs = CONFIRM_ARM_DELAY_MS,
}: BackgroundConfirmDialogProps) {
  const t = useTranslations('background.confirm');
  const titleId = useId();
  const [armed, setArmed] = useState(false);
  // A second click arrives before `pending` reaches the props; the ref closes
  // that window so one opening fires the action at most once.
  const fired = useRef(false);

  useEffect(() => {
    fired.current = false;
    setArmed(false);
    if (!open) return;
    const timer = setTimeout(() => setArmed(true), armDelayMs);
    return () => clearTimeout(timer);
  }, [open, armDelayMs]);

  const actions = confirmDialogActions(
    {
      onCancel,
      onConfirm: () => {
        fired.current = true;
        onConfirm();
      },
    },
    { armed: armed && !fired.current, pending },
  );

  return (
    <Dialog open={open} onClose={actions.cancel} labelledBy={titleId}>
      <div data-testid="background-confirm" data-destructive={destructive ? 'true' : 'false'}>
        <DialogTitle id={titleId}>{title}</DialogTitle>
        <DialogDescription>{consequence}</DialogDescription>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-act="confirm-cancel"
            // Focus starts on cancel: Enter right after opening keeps things as they are.
            autoFocus
            onClick={actions.cancel}
            disabled={pending}
          >
            {t('cancel')}
          </Button>
          <Button
            type="button"
            variant={destructive ? 'danger' : 'default'}
            size="sm"
            data-act="confirm-ok"
            data-armed={armed ? 'true' : 'false'}
            onClick={() => {
              actions.confirm();
            }}
            disabled={pending || !armed}
          >
            {pending ? t('working') : confirmLabel}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  );
}

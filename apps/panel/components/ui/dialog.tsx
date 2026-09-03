'use client';

import { useEffect, useRef, type HTMLAttributes, type ReactNode } from 'react';

import { cn } from '../../lib/cn.js';

export interface DialogProps {
  /** The surface that owns the decision decides when the modal is up. */
  open: boolean;
  /** Escape and the backdrop both land here; closing stays the owner's call. */
  onClose: () => void;
  /** `id` of the heading that names the dialog. */
  labelledBy: string;
  className?: string;
  children: ReactNode;
}

/**
 * The panel's modal primitive, built on the native `<dialog>` element.
 *
 * `showModal()` is what buys the focus trap, the inert background and the
 * Escape key from the platform — the `open` attribute alone buys none of them,
 * which is why it is never handed to React. `data-open` carries the intent for
 * styling and for tests; the element itself carries the behaviour.
 */
export function Dialog({ open, onClose, labelledBy, className, children }: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      data-open={open ? 'true' : 'false'}
      aria-labelledby={labelledBy}
      // Escape reaches React as `cancel`. The event only reports the intent:
      // the effect above is the single place that opens and closes the element,
      // so an owner that must not be interrupted simply ignores the request.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // The backdrop reaches React with the dialog itself as target — but so
        // does a click landing in the element's own padding, which is inside
        // the panel and must not dismiss it. Only the pointer's position
        // against the panel's box tells the two apart.
        const dialog = dialogRef.current;
        if (!dialog || event.target !== dialog) return;
        const { top, bottom, left, right } = dialog.getBoundingClientRect();
        const outside =
          event.clientY < top ||
          event.clientY > bottom ||
          event.clientX < left ||
          event.clientX > right;
        if (outside) onClose();
      }}
      className={cn(
        'm-auto w-[calc(100%-2rem)] max-w-[520px] rounded-lg border border-border bg-card p-5 text-fg',
        'shadow-[0_24px_48px_rgb(0_0_0/0.18)] backdrop:bg-overlay/70',
        className,
      )}
    >
      {children}
    </dialog>
  );
}

export function DialogTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn('m-0 text-lg font-semibold leading-tight', className)} {...props} />;
}

export function DialogDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('mt-1 text-sm text-secondary', className)} {...props} />;
}

export function DialogFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('mt-5 flex justify-end gap-2', className)} {...props} />;
}

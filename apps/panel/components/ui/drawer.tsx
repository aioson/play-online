'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

import { cn } from '../../lib/cn.js';

export interface DrawerProps {
  /** The surface that owns the drawer decides when it is up. */
  open: boolean;
  /** Escape, the backdrop and the close button all land here. */
  onClose: () => void;
  /** `id` of the heading that names the drawer. */
  labelledBy: string;
  /** Accessible name of the close button ("Fechar"). */
  closeLabel: string;
  title: ReactNode;
  /** One mono line under the title: "execução 42 · tarefa do sistema". */
  context?: ReactNode;
  /** Beside the title: the state badge. */
  extra?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}

/**
 * The panel's side drawer, on the native `<dialog>` like `Dialog`:
 * `showModal()` buys the focus trap, the inert page behind and Escape from the
 * platform, so the `open` attribute is never handed to React. The panel sits
 * on the right at desktop width and takes the whole screen below 900 px
 * (`.drawer` in globals.css).
 */
export function Drawer({
  open,
  onClose,
  labelledBy,
  closeLabel,
  title,
  context,
  extra,
  footer,
  className,
  children,
}: DrawerProps) {
  const drawerRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const drawer = drawerRef.current;
    if (!drawer) return;
    if (open && !drawer.open) drawer.showModal();
    if (!open && drawer.open) drawer.close();
  }, [open]);

  return (
    <dialog
      ref={drawerRef}
      data-open={open ? 'true' : 'false'}
      aria-labelledby={labelledBy}
      className={cn('drawer', className)}
      // Escape reaches React as `cancel`; the effect stays the single place
      // that opens and closes the element.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // Only a click on the backdrop has the dialog itself as target and
        // lands outside the panel's box.
        const drawer = drawerRef.current;
        if (!drawer || event.target !== drawer) return;
        const { top, bottom, left, right } = drawer.getBoundingClientRect();
        if (event.clientY < top || event.clientY > bottom || event.clientX < left || event.clientX > right) {
          onClose();
        }
      }}
    >
      <div className="drawer-panel">
        <header className="drawer-header">
          <div className="flex min-w-0 flex-col gap-2">
            <h2 id={labelledBy} className="m-0 text-lg font-semibold leading-tight">
              {title}
            </h2>
            {context ? <p className="m-0 font-mono text-xs text-muted">{context}</p> : null}
            {extra}
          </div>
          <button
            type="button"
            className="drawer-close"
            aria-label={closeLabel}
            data-act="drawer-close"
            onClick={onClose}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
        {footer ? <footer className="drawer-footer">{footer}</footer> : null}
      </div>
    </dialog>
  );
}

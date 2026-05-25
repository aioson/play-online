import type { ReactNode } from 'react';
import { Sidebar } from './Sidebar.js';
import { Topbar, type TopbarProps } from './Topbar.js';

// Phase 3 (panel-ui-core, slice 27) — shell layout.
// Authenticated layout `(panel)/layout.tsx` envolve seus filhos com este
// shell. Topbar recebe hostname + ownerEmail do Installation row (slice 30).
export interface ShellLayoutProps {
  children: ReactNode;
  topbar?: TopbarProps;
}

export function ShellLayout({ children, topbar }: ShellLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col">
      <Topbar {...(topbar ?? {})} />
      <div className="flex flex-1">
        <Sidebar />
        <main className="flex-1 p-6" role="main">
          {children}
        </main>
      </div>
    </div>
  );
}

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
      {/* play-vivo Phase 2 (CAP-pv-runs-screen, AC-pv-43): abaixo de 900 px
          a barra vira faixa sobre o conteúdo, e o conteúdo ganha 16 px de
          respiro. `min-w-0` deixa o `main` encolher dentro do flex, senão uma
          linha longa empurra a tela para a rolagem horizontal. */}
      <div className="flex flex-1 max-[899px]:flex-col">
        <Sidebar />
        <main className="min-w-0 flex-1 p-6 max-[899px]:p-4" role="main">
          {children}
        </main>
      </div>
    </div>
  );
}

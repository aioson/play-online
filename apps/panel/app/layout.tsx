// Phase 3 (panel-ui-core) — root layout. Implementação completa em slice 3 de Lane 2.
// Ver: .aioson/plans/aioson-play-online/plan-panel-ui-core.md
//      .aioson/context/ui-spec-aioson-play-online.md § "Layout shell"

import type { ReactNode } from 'react';

export const metadata = {
  title: 'AIOSON Play Online',
  description: 'Painel admin para publicar apps AIOSON em VPS',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" data-theme="light" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}

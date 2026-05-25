'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Phase 3 (panel-ui-core, slice 31) — auto-refresh wrapper.
// Architect D3-3: polling 5s default. We call `router.refresh()` which
// re-runs Server Components (including (panel)/apps/page.tsx data fetch)
// while preserving client state (form inputs, scroll position).
//
// SSE upgrade (PANEL_LOG_STREAMING flag) fica v1.1 — out-of-scope Phase 3.
export interface AppsAutoRefreshProps {
  intervalMs?: number;
}

export function AppsAutoRefresh({ intervalMs = 5_000 }: AppsAutoRefreshProps) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      router.refresh();
    }, intervalMs);
    return () => clearInterval(id);
  }, [router, intervalMs]);
  return null;
}

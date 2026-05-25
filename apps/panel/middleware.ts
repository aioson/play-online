import createMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing.js';

// Phase 3 (panel-ui-core) — Next.js Edge middleware.
// SCOPE: locale resolution only. Session check stays in the RSC layout
// `app/(panel)/layout.tsx` (Node.js runtime — Prisma TCP unsupported in
// Edge runtime — architect Phase 3 round 2 decision).
export default createMiddleware(routing);

export const config = {
  // Skip API routes + Next.js internals + static assets.
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};

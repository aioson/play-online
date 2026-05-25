// QA Gate D Phase 3 — regression test for H-01 (open redirect).
//
// `auth-actions.ts` and `app/login/page.tsx` validated the `next` parameter
// with `nextRaw.startsWith('/') && !nextRaw.startsWith('//')`, which
// accepted `/\evil.com` (single backslash) plus the percent-encoded slash
// (`%2F`) and backslash (`%5C`) variants. Modern browsers normalize all
// three on the Location header (WHATWG URL spec) → cross-origin redirect.
//
// QA Round 2 fix (slice 38): both call sites delegate to the shared
// `isSafeNextPath` helper in `apps/panel/lib/url-safety.ts`. This test
// pins the rejection set against the real helper.

import { describe, expect, it } from 'vitest';

import { isSafeNextPath } from '../../lib/url-safety.js';

describe('next-path validation — H-01 regression', () => {
  it('rejects backslash-prefixed path that browsers normalize cross-origin', () => {
    expect(isSafeNextPath('/\\evil.com')).toBe(false);
  });

  it('rejects percent-encoded backslash (%5C) that decodes cross-origin', () => {
    expect(isSafeNextPath('/%5Cevil.com')).toBe(false);
    expect(isSafeNextPath('/%5cevil.com')).toBe(false);
  });

  it('rejects percent-encoded slash (%2F) that decodes to //evil.com', () => {
    expect(isSafeNextPath('/%2Fevil.com')).toBe(false);
    expect(isSafeNextPath('/%2fevil.com')).toBe(false);
  });

  it('accepts the safe paths we already cover', () => {
    expect(isSafeNextPath('/apps')).toBe(true);
    expect(isSafeNextPath('/apps/demo')).toBe(true);
    expect(isSafeNextPath('/apps?foo=bar')).toBe(true);
  });

  it('rejects the obvious cross-origin attempts we already cover', () => {
    expect(isSafeNextPath('//evil.com')).toBe(false);
    expect(isSafeNextPath('https://evil.com')).toBe(false);
    expect(isSafeNextPath('evil.com')).toBe(false);
    expect(isSafeNextPath('')).toBe(false);
    expect(isSafeNextPath(null)).toBe(false);
    expect(isSafeNextPath(undefined)).toBe(false);
  });
});

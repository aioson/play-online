// Phase 3 (panel-ui-core, slice 38 — QA Round 2 C-01 fix) — `next` param
// safety helper.
//
// Original predicate accepted backslash-prefixed paths (`/\evil.com`) and
// percent-encoded slash/backslash (`/%2Fevil.com`, `/%5Cevil.com`). Modern
// browsers normalize those on the Location header (WHATWG URL spec), so
// the resulting redirect is cross-origin → open redirect.
//
// Reject:
//   - non-string / empty
//   - missing leading `/`
//   - leading `//`         (protocol-relative)
//   - leading `/\`         (browser-normalized to `//`)
//   - leading `/%2F|%2f`   (encoded `/` → decoded `//`)
//   - leading `/%5C|%5c`   (encoded `\` → decoded `/\` → `//`)
const SAFE_NEXT =
  /^\/(?!\/)(?!\\)(?!%2[fF])(?!%5[cC])[a-zA-Z0-9_\-/.?=&%~+@!$',;:()*]*$/;

export function isSafeNextPath(s: unknown): s is string {
  return typeof s === 'string' && SAFE_NEXT.test(s);
}

// play-desktop-vps-bridge (CAP-pdvb-domains, AC-pdvb-36) — the format of a
// site name, checked in the browser before anything reaches the core. The same
// rule as the core's (`apps/core/src/caddy/platform-addresses.ts`): lowercase
// DNS labels of a-z, 0-9 and `-`, at most 63 each and 253 in all, at least one
// dot, never `*.localhost` and never a bare IP. The core still decides; this
// only lets the field say what is wrong beside it.

export type SiteHostInvalidReason = 'empty' | 'format' | 'localhost' | 'ip';

export type SiteHostValidation =
  | { ok: true; host: string }
  | { ok: false; reason: SiteHostInvalidReason };

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/** Trim, lowercase and drop the root dot — `Loja.Exemplo.com.` is `loja.exemplo.com`. */
export function normalizeSiteHost(raw: string): string {
  return raw.trim().toLowerCase().replace(/\.$/, '');
}

export function validateSiteHost(raw: string): SiteHostValidation {
  const host = normalizeSiteHost(raw);
  if (host === '') return { ok: false, reason: 'empty' };
  if (/^[0-9.]+$/.test(host) || (host.includes(':') && /^[0-9a-f:.]+$/.test(host))) return { ok: false, reason: 'ip' };
  if (host === 'localhost' || host.endsWith('.localhost')) return { ok: false, reason: 'localhost' };
  if (host.length > 253) return { ok: false, reason: 'format' };
  const labels = host.split('.');
  if (labels.length < 2 || !labels.every((label) => LABEL.test(label))) return { ok: false, reason: 'format' };
  return { ok: true, host };
}

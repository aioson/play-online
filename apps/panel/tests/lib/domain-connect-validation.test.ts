import { describe, expect, it } from 'vitest';

import { validateSiteHost } from '../../lib/host-format.js';

// play-desktop-vps-bridge (CAP-pdvb-domains, AC-pdvb-36) — putting a domain on
// an app validates the host with an inline error that names the expected
// format. The field accepts a public site name only: DNS labels of a-z, 0-9 and
// `-` (no leading or trailing hyphen), at most 63 each and 253 in all, with at
// least one dot; never `localhost` and never a bare IP.

describe('validateSiteHost (AC-pdvb-36)', () => {
  it('AC-pdvb-36: accepts a subdomain and an apex', () => {
    expect(validateSiteHost('loja.exemplo.com.br')).toEqual({ ok: true, host: 'loja.exemplo.com.br' });
    expect(validateSiteHost('exemplo.com')).toEqual({ ok: true, host: 'exemplo.com' });
    expect(validateSiteHost('a-b.c1.io')).toEqual({ ok: true, host: 'a-b.c1.io' });
  });

  it('AC-pdvb-36: normalizes case, surrounding spaces and the root dot', () => {
    expect(validateSiteHost('  Loja.Exemplo.COM. ')).toEqual({ ok: true, host: 'loja.exemplo.com' });
  });

  it('AC-pdvb-36: an empty or blank field is empty', () => {
    expect(validateSiteHost('')).toEqual({ ok: false, reason: 'empty' });
    expect(validateSiteHost('   ')).toEqual({ ok: false, reason: 'empty' });
  });

  it('AC-pdvb-36: inner spaces and characters outside a-z, 0-9 and - are a format error', () => {
    expect(validateSiteHost('loja exemplo.com')).toEqual({ ok: false, reason: 'format' });
    expect(validateSiteHost('loja_x.exemplo.com')).toEqual({ ok: false, reason: 'format' });
    expect(validateSiteHost('https://loja.exemplo.com')).toEqual({ ok: false, reason: 'format' });
  });

  it('AC-pdvb-36: localhost and *.localhost never open on the internet', () => {
    expect(validateSiteHost('localhost')).toEqual({ ok: false, reason: 'localhost' });
    expect(validateSiteHost('vps1.localhost')).toEqual({ ok: false, reason: 'localhost' });
  });

  it('AC-pdvb-36: a bare IP is not a site name', () => {
    expect(validateSiteHost('200.234.218.14')).toEqual({ ok: false, reason: 'ip' });
    expect(validateSiteHost('2606:4700::1')).toEqual({ ok: false, reason: 'ip' });
  });

  it('AC-pdvb-36: a label over 63 characters is a format error', () => {
    expect(validateSiteHost(`${'a'.repeat(64)}.exemplo.com`)).toEqual({ ok: false, reason: 'format' });
    expect(validateSiteHost(`${'a'.repeat(63)}.exemplo.com`).ok).toBe(true);
  });

  it('AC-pdvb-36: a name over 253 characters is a format error', () => {
    const label = 'a'.repeat(60);
    const host = [label, label, label, label, 'exemplo.com'].join('.'); // 4*61 + 11 = 255
    expect(host.length).toBeGreaterThan(253);
    expect(validateSiteHost(host)).toEqual({ ok: false, reason: 'format' });
  });

  it('AC-pdvb-36: a label starting or ending with a hyphen is a format error', () => {
    expect(validateSiteHost('-loja.exemplo.com')).toEqual({ ok: false, reason: 'format' });
    expect(validateSiteHost('loja-.exemplo.com')).toEqual({ ok: false, reason: 'format' });
  });

  it('AC-pdvb-36: a name without a dot is a format error', () => {
    expect(validateSiteHost('loja')).toEqual({ ok: false, reason: 'format' });
  });
});

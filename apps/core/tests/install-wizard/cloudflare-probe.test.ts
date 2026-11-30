import { describe, expect, it } from 'vitest';

import {
  CLOUDFLARE_IPV4_RANGES,
  CLOUDFLARE_IPV6_RANGES,
  isCloudflareIp,
} from '../../src/install-wizard/cloudflare-ranges.js';
import { probeDns } from '../../src/install-wizard/dns-probe.js';

// play-desktop-vps-bridge (CAP-pdvb-domains, AC-pdvb-36) — DNS for Cloudflare's
// IPs with the proxy on is accepted as pointed.

const VPS_IP = '200.234.218.14';

describe('Cloudflare ranges (AC-pdvb-36)', () => {
  it('carries the 15 IPv4 and 7 IPv6 ranges Cloudflare publishes', () => {
    expect(CLOUDFLARE_IPV4_RANGES).toHaveLength(15);
    expect(CLOUDFLARE_IPV6_RANGES).toHaveLength(7);
  });

  it('knows the addresses an orange-cloud record answers with', () => {
    // 104.21.x and 172.67.x are what a proxied record of a free zone returns.
    expect(isCloudflareIp('104.21.32.1')).toBe(true);
    expect(isCloudflareIp('172.67.140.20')).toBe(true);
    expect(isCloudflareIp('188.114.97.3')).toBe(true);
    expect(isCloudflareIp('2606:4700:3030::6815:2001')).toBe(true);
  });

  it('refuses the edges of the ranges and anything that is not an IP', () => {
    expect(isCloudflareIp('104.15.255.255')).toBe(false);
    expect(isCloudflareIp('104.32.0.0')).toBe(false);
    expect(isCloudflareIp(VPS_IP)).toBe(false);
    expect(isCloudflareIp('not-an-ip')).toBe(false);
    expect(isCloudflareIp('')).toBe(false);
  });
});

describe('probeDns with the proxy on (AC-pdvb-36)', () => {
  it('a record answering only with Cloudflare IPs counts as pointed', async () => {
    const result = await probeDns('loja.exemplo.com.br', VPS_IP, { resolver: async () => ['104.21.32.1', '172.67.140.20'] });
    expect(result).toEqual({
      status: 'resolved',
      resolvedIps: ['104.21.32.1', '172.67.140.20'],
      expectedIp: VPS_IP,
      proxied: true,
    });
  });

  it('one stray address beside Cloudflare is wrong_ip, with the expected IP', async () => {
    const result = await probeDns('loja.exemplo.com.br', VPS_IP, { resolver: async () => ['104.21.32.1', '198.51.100.7'] });
    expect(result).toMatchObject({ status: 'wrong_ip', expectedIp: VPS_IP, proxied: false });
  });

  it('the grey cloud (the VPS IP itself) is pointed and not proxied', async () => {
    const result = await probeDns('loja.exemplo.com.br', VPS_IP, { resolver: async () => [VPS_IP] });
    expect(result).toMatchObject({ status: 'resolved', proxied: false });
  });
});

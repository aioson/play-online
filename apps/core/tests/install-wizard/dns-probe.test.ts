import { describe, expect, it } from 'vitest';

import { probeDns } from '../../src/install-wizard/dns-probe.js';

describe('probeDns', () => {
  const VPS_IP = '203.0.113.42';

  it('returns resolved when DNS A record matches VPS IP', async () => {
    const result = await probeDns('app.example.com', VPS_IP, {
      resolver: async () => [VPS_IP],
    });
    expect(result.status).toBe('resolved');
    expect(result.resolvedIps).toEqual([VPS_IP]);
  });

  it('returns wrong_ip when DNS resolves to a different IP', async () => {
    const result = await probeDns('app.example.com', VPS_IP, {
      resolver: async () => ['198.51.100.1'],
    });
    expect(result.status).toBe('wrong_ip');
    expect(result.resolvedIps).toEqual(['198.51.100.1']);
    expect(result.expectedIp).toBe(VPS_IP);
  });

  it('returns unresolved when resolver throws (NXDOMAIN)', async () => {
    const result = await probeDns('nonexistent.invalid', VPS_IP, {
      resolver: async () => { throw new Error('ENOTFOUND'); },
    });
    expect(result.status).toBe('unresolved');
    expect(result.resolvedIps).toEqual([]);
  });

  it('returns unresolved on timeout', async () => {
    const result = await probeDns('slow.example.com', VPS_IP, {
      timeoutMs: 50,
      resolver: () => new Promise((resolve) => setTimeout(() => resolve(['1.2.3.4']), 200)),
    });
    expect(result.status).toBe('unresolved');
  });

  it('returns resolved when one of multiple IPs matches', async () => {
    const result = await probeDns('multi.example.com', VPS_IP, {
      resolver: async () => ['198.51.100.1', VPS_IP, '192.0.2.1'],
    });
    expect(result.status).toBe('resolved');
  });

  it('returns unresolved when resolver returns empty array', async () => {
    const result = await probeDns('empty.example.com', VPS_IP, {
      resolver: async () => [],
    });
    expect(result.status).toBe('unresolved');
  });
});

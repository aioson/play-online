import { describe, expect, it } from 'vitest';

import { probeCname, probeDns } from '../../src/install-wizard/dns-probe.js';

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

  it('AC-pdvb-36: a record on the VPS IP is pointed and not proxied', async () => {
    const result = await probeDns('app.example.com', VPS_IP, { resolver: async () => [VPS_IP] });
    expect(result).toMatchObject({ status: 'resolved', proxied: false });
  });

  it('AC-pdvb-36: DNS on another IP stays wrong_ip with the expected IP', async () => {
    const result = await probeDns('app.example.com', VPS_IP, { resolver: async () => ['198.51.100.7'] });
    expect(result).toMatchObject({ status: 'wrong_ip', expectedIp: VPS_IP, proxied: false });
  });
});

// play-online-cloud Phase 2 (CAP-cloud-managed-hint, AC-cloud-07) — the edge
// mode of the domain guide validates a CNAME, not an A record. Same four
// outcomes as probeDns above so both modes of the guide behave the same way,
// plus the normalization the wire actually forces on us (trailing dot, case).
describe('probeCname (AC-cloud-07)', () => {
  const EDGE = 'edge.play.aioson.com';

  it('AC-cloud-07: returns resolved when the CNAME already points at the edge', async () => {
    const result = await probeCname('cliente.example.com', EDGE, {
      resolver: async () => [EDGE],
    });
    expect(result.status).toBe('resolved');
    expect(result.resolvedTargets).toEqual([EDGE]);
    expect(result.expectedTarget).toBe(EDGE);
  });

  it('AC-cloud-07: treats the fully qualified form and case as the same target', async () => {
    const result = await probeCname('cliente.example.com', ' Edge.Play.AIOSON.com ', {
      resolver: async () => ['EDGE.play.aioson.com.'],
    });
    expect(result.status).toBe('resolved');
    expect(result.resolvedTargets).toEqual([EDGE]);
    expect(result.expectedTarget).toBe(EDGE);
  });

  it('AC-cloud-07: returns wrong_target when the CNAME points somewhere else', async () => {
    const result = await probeCname('cliente.example.com', EDGE, {
      resolver: async () => ['edge.other-host.example.net'],
    });
    expect(result.status).toBe('wrong_target');
    expect(result.resolvedTargets).toEqual(['edge.other-host.example.net']);
    expect(result.expectedTarget).toBe(EDGE);
  });

  it('AC-cloud-07: returns unresolved when the resolver throws (NXDOMAIN)', async () => {
    const result = await probeCname('nonexistent.invalid', EDGE, {
      resolver: async () => { throw new Error('ENOTFOUND'); },
    });
    expect(result.status).toBe('unresolved');
    expect(result.resolvedTargets).toEqual([]);
  });

  it('AC-cloud-07: returns unresolved on timeout', async () => {
    const result = await probeCname('slow.example.com', EDGE, {
      timeoutMs: 50,
      resolver: () => new Promise((resolve) => setTimeout(() => resolve([EDGE]), 200)),
    });
    expect(result.status).toBe('unresolved');
  });

  it('AC-cloud-07: returns unresolved when the name has no CNAME record', async () => {
    const result = await probeCname('apex.example.com', EDGE, {
      resolver: async () => [],
    });
    expect(result.status).toBe('unresolved');
    expect(result.resolvedTargets).toEqual([]);
  });

  it('AC-cloud-07: returns resolved when one of several targets matches', async () => {
    const result = await probeCname('cliente.example.com', EDGE, {
      resolver: async () => ['old-edge.example.net', `${EDGE}.`],
    });
    expect(result.status).toBe('resolved');
  });
});

import { describe, expect, it } from 'vitest';
import type { networkInterfaces as NetworkInterfaces } from 'node:os';

import { detectPublicIp, isPublicIpv4 } from '../../src/install-wizard/public-ip.js';

// AC-refound-04 / BR-refound-08 — o guia de domínio mostra o IP do VPS; quando
// a detecção não é possível (NAT, IPv6-only, só interfaces privadas) o painel
// precisa receber null para pedir o IP ao operador, nunca um palpite errado.

type InterfaceMap = ReturnType<typeof NetworkInterfaces>;

function interfacesReturning(map: InterfaceMap): typeof NetworkInterfaces {
  return (() => map) as unknown as typeof NetworkInterfaces;
}

function ipv4(address: string, internal = false) {
  return {
    address,
    netmask: '255.255.255.0',
    family: 'IPv4' as const,
    mac: '00:00:00:00:00:00',
    internal,
    cidr: `${address}/24`,
  };
}

describe('detectPublicIp', () => {
  it('AC-refound-04: prefers the explicit VPS_PUBLIC_IP override', () => {
    const result = detectPublicIp({
      envOverride: '203.0.113.10',
      interfaces: interfacesReturning({ eth0: [ipv4('198.51.100.7')] }),
    });

    expect(result).toEqual({ ip: '203.0.113.10', source: 'env_override' });
  });

  it('AC-refound-04: falls back to the first public IPv4 interface address', () => {
    const result = detectPublicIp({
      envOverride: undefined,
      interfaces: interfacesReturning({
        lo: [ipv4('127.0.0.1', true)],
        eth0: [ipv4('192.168.1.20')],
        eth1: [ipv4('198.51.100.7')],
      }),
    });

    expect(result).toEqual({ ip: '198.51.100.7', source: 'network_interface' });
  });

  it('BR-refound-08: returns null when only private addresses exist (NAT)', () => {
    const result = detectPublicIp({
      envOverride: undefined,
      interfaces: interfacesReturning({
        lo: [ipv4('127.0.0.1', true)],
        eth0: [ipv4('10.0.0.243')],
        docker0: [ipv4('172.17.0.1')],
        wsl: [ipv4('192.168.0.5')],
        cgnat: [ipv4('100.64.0.9')],
      }),
    });

    expect(result).toEqual({ ip: null, source: 'unavailable' });
  });

  it('BR-refound-08: returns null when there is no IPv4 interface at all', () => {
    const result = detectPublicIp({
      envOverride: undefined,
      interfaces: interfacesReturning({}),
    });

    expect(result).toEqual({ ip: null, source: 'unavailable' });
  });

  it('ignores a blank override instead of reporting an empty IP', () => {
    const result = detectPublicIp({
      envOverride: '   ',
      interfaces: interfacesReturning({ eth0: [ipv4('198.51.100.7')] }),
    });

    expect(result).toEqual({ ip: '198.51.100.7', source: 'network_interface' });
  });

  it('classifies the reserved ranges that never belong to a public VPS', () => {
    for (const privateIp of [
      '10.0.0.1',
      '127.0.0.1',
      '169.254.10.1',
      '172.16.0.1',
      '172.31.255.254',
      '192.168.0.1',
      '100.64.0.1',
      '0.0.0.0',
      '239.255.255.250',
      'not-an-ip',
    ]) {
      expect(isPublicIpv4(privateIp)).toBe(false);
    }

    for (const publicIp of ['198.51.100.7', '203.0.113.10', '8.8.8.8', '172.32.0.1']) {
      expect(isPublicIpv4(publicIp)).toBe(true);
    }
  });
});

import { BlockList, isIP } from 'node:net';

// play-desktop-vps-bridge (CAP-pdvb-domains, AC-pdvb-36) — the addresses
// Cloudflare answers with when the proxy of a record is on (the orange cloud).
// A host that resolves only to them is pointed at Cloudflare, which forwards to
// the VPS: the probe counts it as pointed instead of `wrong_ip`.
//
// Versioned in code, not fetched: the probe never depends on a third party
// answering. Source: https://www.cloudflare.com/ips-v4 and /ips-v6, the same
// lists as `GET https://api.cloudflare.com/client/v4/ips` (etag
// 38f79d050aa027e3be3865e495dcc9bc), read on 2026-11-29.

export const CLOUDFLARE_RANGES_SOURCE_DATE = '2026-11-29';

export const CLOUDFLARE_IPV4_RANGES = [
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
] as const;

export const CLOUDFLARE_IPV6_RANGES = [
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
] as const;

const ranges = new BlockList();
for (const cidr of CLOUDFLARE_IPV4_RANGES) addSubnet(cidr, 'ipv4');
for (const cidr of CLOUDFLARE_IPV6_RANGES) addSubnet(cidr, 'ipv6');

function addSubnet(cidr: string, family: 'ipv4' | 'ipv6'): void {
  const [network, prefix] = cidr.split('/');
  ranges.addSubnet(network!, Number(prefix), family);
}

/** True when `ip` is one of Cloudflare's proxy addresses. Anything not an IP is false. */
export function isCloudflareIp(ip: string): boolean {
  const family = isIP(ip.trim());
  if (family === 0) return false;
  return ranges.check(ip.trim(), family === 4 ? 'ipv4' : 'ipv6');
}

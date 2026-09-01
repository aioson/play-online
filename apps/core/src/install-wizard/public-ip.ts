import { networkInterfaces } from 'node:os';

// Refoundation Phase 2 (AC-refound-04, BR-refound-08) — o guia de domínio
// precisa mostrar ao cliente o IP para onde apontar o registro DNS.
// A detecção é local por decisão: um serviço externo de echo-IP seria mais uma
// dependência de rede no caminho do onboarding, e a maioria dos VPS expõe o
// endereço público direto na interface. Quando isso não vale (NAT, IPv6-only,
// egress bloqueado) a função devolve null e o painel pede o IP ao operador em
// vez de adivinhar.

export type PublicIpSource = 'env_override' | 'network_interface' | 'unavailable';

export interface PublicIpResult {
  ip: string | null;
  source: PublicIpSource;
}

export interface DetectPublicIpOptions {
  /** Injectable for tests. Defaults to os.networkInterfaces(). */
  interfaces?: typeof networkInterfaces;
  /** Injectable for tests. Defaults to process.env.VPS_PUBLIC_IP. */
  envOverride?: string | undefined;
}

/**
 * Blocos IPv4 que nunca são endereço público de VPS: loopback, privados
 * (RFC 1918), link-local (RFC 3927), CGNAT (RFC 6598) e o range de teste.
 */
function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts as [number, number, number, number];
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

export function isPublicIpv4(ip: string): boolean {
  return !isPrivateIpv4(ip);
}

/**
 * Resolve o IP público do VPS: override explícito → primeira interface IPv4
 * pública → null (BR-refound-08: o painel oferece entrada manual).
 */
export function detectPublicIp(opts: DetectPublicIpOptions = {}): PublicIpResult {
  const override = (opts.envOverride ?? process.env.VPS_PUBLIC_IP)?.trim();
  if (override) {
    return { ip: override, source: 'env_override' };
  }

  const list = (opts.interfaces ?? networkInterfaces)();
  for (const addresses of Object.values(list)) {
    for (const address of addresses ?? []) {
      if (address.family !== 'IPv4' || address.internal) continue;
      if (isPublicIpv4(address.address)) {
        return { ip: address.address, source: 'network_interface' };
      }
    }
  }

  return { ip: null, source: 'unavailable' };
}

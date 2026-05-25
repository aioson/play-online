import { resolve4 } from 'node:dns/promises';

export type DnsResult = 'resolved' | 'wrong_ip' | 'unresolved';

export interface DnsProbeResult {
  status: DnsResult;
  resolvedIps: string[];
  expectedIp: string;
}

export interface DnsProbeOptions {
  timeoutMs?: number;
  resolver?: (hostname: string) => Promise<string[]>;
}

const DEFAULT_TIMEOUT_MS = 10_000;

export async function probeDns(
  hostname: string,
  vpsPublicIp: string,
  opts: DnsProbeOptions = {},
): Promise<DnsProbeResult> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const doResolve = opts.resolver ?? resolve4;

  let resolvedIps: string[];
  try {
    resolvedIps = await withTimeout(doResolve(hostname), timeoutMs);
  } catch {
    return { status: 'unresolved', resolvedIps: [], expectedIp: vpsPublicIp };
  }

  if (resolvedIps.length === 0) {
    return { status: 'unresolved', resolvedIps: [], expectedIp: vpsPublicIp };
  }

  const match = resolvedIps.some((ip) => ip === vpsPublicIp);
  return {
    status: match ? 'resolved' : 'wrong_ip',
    resolvedIps,
    expectedIp: vpsPublicIp,
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('DNS timeout')), ms);
    promise
      .then((v) => { clearTimeout(timer); resolve(v); })
      .catch((e) => { clearTimeout(timer); reject(e); });
  });
}

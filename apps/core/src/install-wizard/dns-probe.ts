import { resolve4, resolveCname } from 'node:dns/promises';

import { isCloudflareIp } from './cloudflare-ranges.js';

export type DnsResult = 'resolved' | 'wrong_ip' | 'unresolved';

export interface DnsProbeResult {
  status: DnsResult;
  resolvedIps: string[];
  expectedIp: string;
  /**
   * play-desktop-vps-bridge (AC-pdvb-36): the record answers only with
   * Cloudflare's proxy addresses (orange cloud). It counts as pointed — the VPS
   * IP sits behind Cloudflare and never shows in DNS.
   */
  proxied: boolean;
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
    return { status: 'unresolved', resolvedIps: [], expectedIp: vpsPublicIp, proxied: false };
  }

  if (resolvedIps.length === 0) {
    return { status: 'unresolved', resolvedIps: [], expectedIp: vpsPublicIp, proxied: false };
  }

  const match = resolvedIps.some((ip) => ip === vpsPublicIp);
  // Every answer has to be Cloudflare's: one stray address beside them is a
  // record pointing somewhere else, and the person has to see it.
  const proxied = !match && resolvedIps.every(isCloudflareIp);
  return {
    status: match || proxied ? 'resolved' : 'wrong_ip',
    resolvedIps,
    expectedIp: vpsPublicIp,
    proxied,
  };
}

// play-online-cloud Phase 2 (CAP-cloud-managed-hint, AC-cloud-07) — the same
// propagation check as probeDns, for the installation that sits behind an edge
// instead of answering on its own public IP. There the client never points an A
// record at a machine: it points a CNAME at the edge host, so "is the record
// live?" is a CNAME question and an A-record answer would be meaningless.
//
// Both probes stay side by side on purpose (BR-cloud-10): without
// `PLAY_EDGE_TARGET` the guide keeps asking probeDns exactly as today
// (AC-refound-04), and only the configured edge mode reaches this one.

export type CnameResult = 'resolved' | 'wrong_target' | 'unresolved';

export interface CnameProbeResult {
  status: CnameResult;
  /** Canonical names the record answered with, normalized for display. */
  resolvedTargets: string[];
  expectedTarget: string;
}

export interface CnameProbeOptions {
  timeoutMs?: number;
  resolver?: (hostname: string) => Promise<string[]>;
}

/**
 * Resolve `hostname`'s CNAME and compare it against the edge host.
 *
 * A DNS name is case-insensitive and resolvers are free to hand back the fully
 * qualified form with a trailing dot, so both sides are normalized before the
 * comparison — otherwise `edge.aioson.com.` would read as a wrong target and
 * the guide would tell a client with a correct record to fix it.
 */
export async function probeCname(
  hostname: string,
  expectedTarget: string,
  opts: CnameProbeOptions = {},
): Promise<CnameProbeResult> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const doResolve = opts.resolver ?? resolveCname;
  const expected = normalizeDnsName(expectedTarget);

  let targets: string[];
  try {
    targets = await withTimeout(doResolve(hostname), timeoutMs);
  } catch {
    return { status: 'unresolved', resolvedTargets: [], expectedTarget: expected };
  }

  const resolvedTargets = targets.map(normalizeDnsName).filter((name) => name.length > 0);
  if (resolvedTargets.length === 0) {
    return { status: 'unresolved', resolvedTargets: [], expectedTarget: expected };
  }

  const match = resolvedTargets.some((name) => name === expected);
  return {
    status: match ? 'resolved' : 'wrong_target',
    resolvedTargets,
    expectedTarget: expected,
  };
}

/** Lowercase and drop the root label so `Edge.Example.com.` === `edge.example.com`. */
export function normalizeDnsName(name: string): string {
  return name.trim().toLowerCase().replace(/\.+$/, '');
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('DNS timeout')), ms);
    promise
      .then((v) => { clearTimeout(timer); resolve(v); })
      .catch((e) => { clearTimeout(timer); reject(e); });
  });
}

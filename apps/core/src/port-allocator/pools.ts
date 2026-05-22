// Pool definitions for PortAllocator.
//
// Reserved ranges (see .aioson/docs/integrations/port-management.md §1):
//   - 3001–3099  Play Services (fixed)              — n/a online (no services v1)
//   - 3100–3299  Internal                           — reserved
//   - 3300–3499  Marketplace apps (dynamic)         — pool 'marketplace' (v1)
//   - 3500–3999  Drafts                             — reserved (not used v1)
//   - 4000–49151 Free range                         — reserved
//
// v1 only allocates 'marketplace'. Other pools are placeholders for future
// kinds (bridge, service) — see App.kind enum reserved values in schema.

export type PoolKind = 'marketplace';

export interface PoolRange {
  readonly start: number;
  readonly end: number;
}

export const POOLS: Record<PoolKind, PoolRange> = {
  marketplace: { start: 3300, end: 3499 },
};

export function poolSize(kind: PoolKind): number {
  const { start, end } = POOLS[kind];
  return end - start + 1;
}

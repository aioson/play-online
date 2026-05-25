export interface ResourceEstimate {
  ramMb: number;
  cores: number;
  diskMb: number;
}

export interface EstimateInput {
  processes?: number;
  requiresAuthEmbedded?: boolean;
}

const BASE_RAM_MB = 512;
const PER_PROCESS_MB = 128;
const AUTH_OVERHEAD_MB = 256;
const BASE_DISK_MB = 500;
const DEFAULT_CORES = 1;

export function estimateResources(input: EstimateInput = {}): ResourceEstimate {
  const processes = input.processes ?? 1;
  const ramMb = BASE_RAM_MB + PER_PROCESS_MB * processes + (input.requiresAuthEmbedded ? AUTH_OVERHEAD_MB : 0);
  return {
    ramMb,
    cores: DEFAULT_CORES,
    diskMb: BASE_DISK_MB,
  };
}

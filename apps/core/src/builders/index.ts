import { createDockerfileBuildPlan } from './dockerfile.js';
import { createNixpacksBuildPlan } from './nixpacks.js';
import type { BuildPlan, BuildPlanInput } from './types.js';

export function createBuildPlan(input: BuildPlanInput): BuildPlan {
  if (input.buildType === 'dockerfile') return createDockerfileBuildPlan(input);
  return createNixpacksBuildPlan(input);
}

export * from './dockerfile.js';
export * from './nixpacks.js';
export * from './types.js';

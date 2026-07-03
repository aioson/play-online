import { createImageRef } from './dockerfile.js';
import type { BuildPlan, BuildPlanInput } from './types.js';

export function createNixpacksBuildPlan(input: BuildPlanInput): BuildPlan {
  const imageRef = createImageRef(input.serviceSlug, input.commitSha);
  return {
    buildType: 'auto',
    imageRef,
    dockerfilePath: input.dockerfilePath,
    commands: [['build', '-t', imageRef, '.']],
  };
}

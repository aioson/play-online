import type { BuildPlan, BuildPlanInput } from './types.js';

export function createDockerfileBuildPlan(input: BuildPlanInput): BuildPlan {
  const imageRef = createImageRef(input.serviceSlug, input.commitSha);
  return {
    buildType: 'dockerfile',
    imageRef,
    dockerfilePath: input.dockerfilePath,
    commands: [['build', '-f', input.dockerfilePath, '-t', imageRef, '.']],
  };
}

export function createImageRef(serviceSlug: string, commitSha: string): string {
  return `aioson-play/${serviceSlug}:${commitSha.slice(0, 12)}`;
}

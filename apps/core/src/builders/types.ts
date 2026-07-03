export type PaasBuildType = 'auto' | 'dockerfile';

export interface BuildPlan {
  buildType: PaasBuildType;
  imageRef: string;
  dockerfilePath: string;
  commands: string[][];
}

export interface BuildPlanInput {
  serviceSlug: string;
  commitSha: string;
  buildType: PaasBuildType;
  dockerfilePath: string;
}

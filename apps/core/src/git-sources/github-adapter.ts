import type { GitRepositorySourceInput } from './types.js';

export function createGitHubSource(input: {
  repositoryOwner: string;
  repositoryName: string;
  branch: string;
  commitSha: string;
}): GitRepositorySourceInput {
  return {
    sourceKind: 'github',
    repositoryUrl: `https://github.com/${input.repositoryOwner}/${input.repositoryName}.git`,
    repositoryOwner: input.repositoryOwner,
    repositoryName: input.repositoryName,
    branch: input.branch,
    commitSha: input.commitSha,
  };
}

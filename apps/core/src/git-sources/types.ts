export type GitSourceKind = 'github' | 'generic_git';

export interface GitRepositorySourceInput {
  sourceKind: GitSourceKind;
  repositoryUrl: string;
  repositoryOwner: string | null;
  repositoryName: string | null;
  branch: string;
  commitSha: string;
}

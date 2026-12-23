/**
 * Shared types for GitHub connection and repository management (INT-01, Tasks 37–38).
 * No `node:*` or `electron` import.
 */

export interface GitHubStatus {
  connected: boolean;
  login?: string;
  name?: string;
  avatarUrl?: string;
  scopes: string[];
  readOnly: boolean;
  expired?: boolean;
  error?: string;
}

export interface GitHubRepo {
  id: number;
  fullName: string;
  owner: string;
  name: string;
  private: boolean;
  defaultBranch: string;
  cloneUrl: string;
  htmlUrl: string;
  description: string | null;
  updatedAt: string;
}

export interface GitHubBranch {
  name: string;
  sha: string;
  protected: boolean;
}

export interface GitHubCommit {
  sha: string;
  message: string;
  author: string;
  date: string;
}

export interface GitHubPull {
  number: number;
  title: string;
  state: string;
  user: string;
  headRef: string;
  baseRef: string;
  headSha: string;
  htmlUrl: string;
  updatedAt: string;
}

export interface GitHubIssue {
  number: number;
  title: string;
  state: string;
  user: string;
  htmlUrl: string;
  updatedAt: string;
}

export interface GitHubCheckRun {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  htmlUrl: string | null;
}

export interface GitHubConnectResult {
  ok: boolean;
  mode?: 'web' | 'device' | 'pat';
  userCode?: string;
  verificationUri?: string;
  error?: string;
}

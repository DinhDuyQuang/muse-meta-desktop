/**
 * Shared types for Sign in with Vercel & Vercel management (INT-02, Task 39).
 * No `node:*` or `electron` import.
 */

export interface VercelStatus {
  connected: boolean;
  restApiOk: boolean;
  username?: string;
  email?: string;
  error?: string;
}

export interface VercelTeam {
  id: string;
  slug: string;
  name: string;
}

export interface VercelProject {
  id: string;
  name: string;
  framework: string | null;
  updatedAt: number;
}

export interface VercelDeployment {
  uid: string;
  name: string;
  url: string;
  state: string;
  target: string | null;
  createdAt: number;
}

export interface VercelDomain {
  name: string;
  verified: boolean;
}

export interface VercelEnvVar {
  id: string;
  key: string;
  maskedValue: '••••••••';
  target: string[];
  type: string;
}

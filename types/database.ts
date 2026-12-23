export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  watchers_count?: number;
  language: string | null;
  topics: string[];
  created_at: string;
  updated_at: string;
  pushed_at: string;
  homepage: string | null;
  default_branch?: string;
  size?: number;
  license?: { name: string; spdx_id: string } | null;
  owner: {
    login: string;
    avatar_url: string;
    html_url: string;
  };
}

export interface GitHubContributor {
  id: number;
  login: string;
  avatar_url: string;
  html_url: string;
  contributions: number;
}

export interface GitHubCommitItem {
  sha: string;
  message: string;
  authorName: string;
  date: string;
  html_url: string;
}

export interface GitHubRelease {
  tag_name: string;
  name: string | null;
  published_at: string;
  html_url: string;
}

export interface GitHubTreeNode {
  path: string;
  type: "blob" | "tree";
  size?: number;
}

export interface GitHubRepoFullDetail {
  repo: GitHubRepo;
  languages: Record<string, number>;
  contributors: GitHubContributor[];
  recentCommits: GitHubCommitItem[];
  latestRelease: GitHubRelease | null;
  readme: string | null;
  tree: GitHubTreeNode[];
  treeTruncated: boolean;
  rateLimit: {
    limit: number | null;
    remaining: number | null;
    resetAt: string | null;
  };
}

export interface RepoAISummary {
  simpleExplanation: string;
  whyViralOrHelpful: string;
  problemItSolves: string;
  targetAudience: string;
  keyFeatures: string[];
  architectureOverview: string;
  gettingStartedTips: string[];
  beginnerExplanation: string;
  generatedBy: "ai" | "metadata-fallback";
  provider?: string;
  generatedAt: string;
}

export interface GitDiagramEdge {
  from: string;
  to: string;
  label: string;
  dashed?: boolean;
}

export interface GitDiagramNode {
  id: string;
  title: string;
  fileName: string;
  path: string;
  kind: "actor" | "page" | "api" | "component" | "service" | "data" | "infra";
  group: string;
}

export interface GitDiagramGroup {
  id: string;
  label: string;
  tone: "blue" | "amber" | "rose" | "emerald" | "violet";
  nodeIds: string[];
}

export interface GitDiagramResult {
  mermaidCode: string;
  explanation: string;
  layers: {
    name: string;
    paths: string[];
    role: string;
  }[];
  nodePaths: Record<string, string>;
  detectedStack: string[];
  generatedBy: "ai" | "code-analyzer" | "tree-analyzer";
  provider?: string;
  generatedAt: string;
  analyzedFilesCount?: number;
  importEdgesCount?: number;
  nodes?: GitDiagramNode[];
  edges?: GitDiagramEdge[];
  groups?: GitDiagramGroup[];
}

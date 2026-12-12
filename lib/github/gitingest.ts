import {
  fetchGitHubFileContent,
  fetchGitHubRepoFullDetail,
} from "@/lib/github/repo-detail";
import type { GitHubTreeNode } from "@/types/database";

export interface GitingestOptions {
  owner: string;
  repo: string;
  maxFiles?: number;
  maxFileBytes?: number;
  includeExtensions?: string[];
  excludePattern?: string;
}

export interface GitingestResult {
  repoFullName: string;
  branch: string;
  fileCount: number;
  totalChars: number;
  estimatedTokens: number;
  treeSummary: string;
  digestText: string;
  includedFiles: { path: string; chars: number }[];
  skippedCount: number;
}

const IGNORED_DIRS = [
  "node_modules/",
  ".git/",
  "dist/",
  "build/",
  ".next/",
  "out/",
  "target/",
  "vendor/",
  "__pycache__/",
  ".venv/",
  "venv/",
  "coverage/",
];

const IGNORED_FILES = [
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lockb",
  "cargo.lock",
  "poetry.lock",
  "go.sum",
];

const BINARY_EXTS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".svg", ".woff", ".woff2",
  ".ttf", ".eot", ".pdf", ".zip", ".tar", ".gz", ".exe", ".dll", ".so", ".dylib",
  ".mp4", ".mp3", ".wav", ".wasm", ".bin", ".lock",
]);

function isTextSourceFile(path: string): boolean {
  const lower = path.toLowerCase();
  if (IGNORED_DIRS.some((d) => lower.includes(d))) return false;
  const base = lower.split("/").pop() || "";
  if (IGNORED_FILES.includes(base)) return false;
  const dot = base.lastIndexOf(".");
  if (dot !== -1) {
    const ext = base.slice(dot);
    if (BINARY_EXTS.has(ext)) return false;
  }
  return true;
}

function priorityScore(path: string): number {
  const lower = path.toLowerCase();
  if (lower === "readme.md") return 100;
  if (
    ["package.json", "pyproject.toml", "cargo.toml", "go.mod", "dockerfile", "docker-compose.yml"].includes(
      lower
    )
  ) {
    return 95;
  }
  if (/^(src|app|lib|core|pkg|cmd)\//.test(lower)) return 80;
  if (lower.endsWith(".md")) return 40;
  return 60;
}

function buildAsciiTree(nodes: GitHubTreeNode[]): string {
  const limited = nodes.slice(0, 120);
  const lines = limited.map((n) => `${n.type === "tree" ? "📁" : "📄"} ${n.path}`);
  if (nodes.length > 120) {
    lines.push(`... (${nodes.length - 120} more entries)`);
  }
  return lines.join("\n");
}

export async function generateGitingest(opts: GitingestOptions): Promise<GitingestResult> {
  const maxFiles = Math.min(opts.maxFiles ?? 18, 30);
  const maxFileBytes = opts.maxFileBytes ?? 45_000;

  const detailRes = await fetchGitHubRepoFullDetail(opts.owner, opts.repo);
  if (detailRes.error || !detailRes.data) {
    throw new Error(detailRes.error || "Unable to fetch repository.");
  }

  const detail = detailRes.data;
  const branch = detail.repo.default_branch || "main";

  const extFilter = (opts.includeExtensions || [])
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .map((e) => (e.startsWith(".") ? e : `.${e}`));

  const excludeRegex = opts.excludePattern?.trim()
    ? new RegExp(opts.excludePattern.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
    : null;

  const candidates = detail.tree
    .filter((n) => n.type === "blob" && isTextSourceFile(n.path))
    .filter((n) => !n.size || n.size <= maxFileBytes)
    .filter((n) => {
      if (extFilter.length === 0) return true;
      return extFilter.some((ext) => n.path.toLowerCase().endsWith(ext));
    })
    .filter((n) => (excludeRegex ? !excludeRegex.test(n.path) : true))
    .sort((a, b) => priorityScore(b.path) - priorityScore(a.path));

  const selected = candidates.slice(0, maxFiles);
  const skippedCount = Math.max(0, candidates.length - selected.length);

  const fetched = await Promise.all(
    selected.map(async (node) => {
      const res = await fetchGitHubFileContent(opts.owner, opts.repo, node.path);
      if (res.content) {
        return { path: node.path, content: res.content.slice(0, 20_000) };
      }
      return null;
    })
  );

  const validFiles = fetched.filter((f): f is { path: string; content: string } => Boolean(f));
  const treeSummary = buildAsciiTree(detail.tree);

  const sections: string[] = [
    `================================================`,
    `REPOSITORY: ${detail.repo.full_name}`,
    `URL: ${detail.repo.html_url}`,
    `DESCRIPTION: ${detail.repo.description || "N/A"}`,
    `STARS: ${detail.repo.stargazers_count} | FORKS: ${detail.repo.forks_count} | BRANCH: ${branch}`,
    `================================================`,
    ``,
    `DIRECTORY STRUCTURE:`,
    treeSummary,
    ``,
  ];

  for (const file of validFiles) {
    sections.push(`================================================`);
    sections.push(`FILE: ${file.path}`);
    sections.push(`================================================`);
    sections.push(file.content);
    sections.push(``);
  }

  const digestText = sections.join("\n");
  const totalChars = digestText.length;

  return {
    repoFullName: detail.repo.full_name,
    branch,
    fileCount: validFiles.length,
    totalChars,
    estimatedTokens: Math.ceil(totalChars / 4),
    treeSummary,
    digestText,
    includedFiles: validFiles.map((f) => ({ path: f.path, chars: f.content.length })),
    skippedCount,
  };
}

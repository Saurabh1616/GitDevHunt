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

export interface GitingestFileEntry {
  path: string;
  chars: number;
  tokens: number;
  truncated: boolean;
}

export interface GitingestResult {
  repoFullName: string;
  branch: string;
  fileCount: number;
  totalChars: number;
  estimatedTokens: number;
  treeSummary: string;
  digestText: string;
  includedFiles: GitingestFileEntry[];
  skippedCount: number;
  skippedBinaryOrIgnored: number;
  contextFit: { model: string; fits: boolean; pct: number }[];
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
  ".turbo/",
  ".vercel/",
];

const IGNORED_FILES = new Set([
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lockb",
  "bun.lock",
  "cargo.lock",
  "poetry.lock",
  "go.sum",
  "composer.lock",
  "gemfile.lock",
  "tsconfig.tsbuildinfo",
]);

const BINARY_EXTS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".svg", ".woff", ".woff2",
  ".ttf", ".eot", ".otf", ".pdf", ".zip", ".tar", ".gz", ".rar", ".7z",
  ".exe", ".dll", ".so", ".dylib", ".mp4", ".mp3", ".wav", ".ogg", ".mov",
  ".wasm", ".bin", ".lock", ".sqlite", ".db", ".pyc", ".class", ".map",
]);

function isTextSourceFile(path: string): boolean {
  const lower = path.toLowerCase();
  if (IGNORED_DIRS.some((d) => lower.startsWith(d) || lower.includes(`/${d}`))) return false;
  const base = lower.split("/").pop() || "";
  if (IGNORED_FILES.has(base)) return false;
  if (base.endsWith(".min.js") || base.endsWith(".min.css") || base.endsWith(".d.ts")) return false;
  const dot = base.lastIndexOf(".");
  if (dot !== -1 && BINARY_EXTS.has(base.slice(dot))) return false;
  return true;
}

function globToRegex(pattern: string): RegExp {
  const escaped = pattern
    .trim()
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "__DOUBLE_STAR__")
    .replace(/\*/g, "[^/]*")
    .replace(/\?/g, ".")
    .replace(/__DOUBLE_STAR__/g, ".*");
  return new RegExp(escaped, "i");
}

function estimateTokensForText(text: string): number {
  // Code tends to average ~3.6 chars/token vs ~4.2 for prose
  const symbolDensity = (text.match(/[{}()[\];.,:=<>+\-*/&|!]/g) || []).length / Math.max(1, text.length);
  const charsPerToken = symbolDensity > 0.08 ? 3.5 : 4.0;
  return Math.ceil(text.length / charsPerToken);
}

function priorityScore(path: string): number {
  const lower = path.toLowerCase();
  const base = lower.split("/").pop() || "";
  if (lower === "readme.md") return 120;
  if (
    ["package.json", "pyproject.toml", "cargo.toml", "go.mod", "dockerfile", "docker-compose.yml", "compose.yaml", ".env.example"].includes(
      lower
    )
  ) {
    return 110;
  }
  if (/^(src\/)?(app\/page|app\/layout|main|index|app|server|cli)\.(ts|tsx|js|jsx|py|go|rs)$/.test(lower)) {
    return 102;
  }
  if (/\/route\.(ts|tsx|js|jsx)$/.test(lower)) return 94;
  if (/\/page\.(ts|tsx|js|jsx)$/.test(lower)) return 90;
  if (/^(src|app|lib|core|pkg|cmd|internal|server|api)\//.test(lower)) return 82;
  if (/\.(ts|tsx|py|go|rs)$/.test(base)) return 72;
  if (/\.(js|jsx|vue|svelte|sql|prisma)$/.test(base)) return 66;
  if (/(test|spec)\./.test(base) || /(^|\/)(tests?|__tests__)\//.test(lower)) return 30;
  if (lower.endsWith(".md")) return 42;
  if (/\.(css|scss|less)$/.test(base)) return 25;
  return 50;
}

interface TreeDir {
  dirs: Map<string, TreeDir>;
  files: string[];
}

function buildRealAsciiTree(nodes: GitHubTreeNode[]): string {
  const root: TreeDir = { dirs: new Map(), files: [] };

  const visible = nodes
    .filter((n) => {
      const lower = n.path.toLowerCase();
      if (IGNORED_DIRS.some((d) => lower.startsWith(d) || lower.includes(`/${d}`))) return false;
      return true;
    })
    .slice(0, 260);

  for (const node of visible) {
    const parts = node.path.split("/").filter(Boolean);
    if (parts.length === 0) continue;
    let cursor = root;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      if (isLast && node.type === "blob") {
        if (!cursor.files.includes(part)) cursor.files.push(part);
      } else {
        if (!cursor.dirs.has(part)) {
          cursor.dirs.set(part, { dirs: new Map(), files: [] });
        }
        cursor = cursor.dirs.get(part)!;
      }
    }
  }

  const lines: string[] = [];
  const render = (dir: TreeDir, prefix: string, depth: number) => {
    if (depth > 6) return;
    const dirNames = Array.from(dir.dirs.keys()).sort((a, b) => a.localeCompare(b));
    const fileNames = [...dir.files].sort((a, b) => a.localeCompare(b));
    const entries = [
      ...dirNames.map((name) => ({ name, isDir: true })),
      ...fileNames.map((name) => ({ name, isDir: false })),
    ];

    entries.forEach((entry, idx) => {
      const isLast = idx === entries.length - 1;
      const connector = isLast ? "└── " : "├── ";
      lines.push(`${prefix}${connector}${entry.name}${entry.isDir ? "/" : ""}`);
      if (entry.isDir) {
        const nextPrefix = prefix + (isLast ? "    " : "│   ");
        render(dir.dirs.get(entry.name)!, nextPrefix, depth + 1);
      }
    });
  };

  render(root, "", 0);
  if (nodes.length > visible.length) {
    lines.push(`... (${nodes.length - visible.length} more entries omitted from tree)`);
  }
  return lines.join("\n");
}

export async function generateGitingest(opts: GitingestOptions): Promise<GitingestResult> {
  const maxFiles = Math.min(Math.max(opts.maxFiles ?? 24, 5), 45);
  const maxFileBytes = Math.min(Math.max(opts.maxFileBytes ?? 55_000, 10_000), 150_000);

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

  const excludeRegexes = (opts.excludePattern || "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map(globToRegex);

  const allBlobs = detail.tree.filter((n) => n.type === "blob");
  const textBlobs = allBlobs.filter((n) => isTextSourceFile(n.path));
  const skippedBinaryOrIgnored = allBlobs.length - textBlobs.length;

  const candidates = textBlobs
    .filter((n) => !n.size || n.size <= maxFileBytes)
    .filter((n) => {
      if (extFilter.length === 0) return true;
      return extFilter.some((ext) => n.path.toLowerCase().endsWith(ext));
    })
    .filter((n) =>
      excludeRegexes.length > 0 ? !excludeRegexes.some((rx) => rx.test(n.path)) : true
    )
    .sort((a, b) => priorityScore(b.path) - priorityScore(a.path));

  const selected = candidates.slice(0, maxFiles);
  const skippedCount = Math.max(0, candidates.length - selected.length);

  // Batch fetch in chunks of 10 so we stay fast & gentle on network
  const validFiles: { path: string; content: string; truncated: boolean }[] = [];
  for (let i = 0; i < selected.length; i += 10) {
    const batch = selected.slice(i, i + 10);
    const fetched = await Promise.all(
      batch.map(async (node) => {
        const res = await fetchGitHubFileContent(opts.owner, opts.repo, node.path, branch);
        if (res.content) {
          const truncated = res.content.length > 30_000;
          const content = truncated
            ? `${res.content.slice(0, 30_000)}\n... [truncated after 30,000 chars]`
            : res.content;
          return { path: node.path, content, truncated };
        }
        return null;
      })
    );
    for (const f of fetched) {
      if (f) validFiles.push(f);
    }
  }

  const treeSummary = buildRealAsciiTree(detail.tree);

  const sections: string[] = [
    `Directory structure:`,
    `└── ${detail.repo.name}/`,
    ...treeSummary.split("\n").map((l) => `    ${l}`),
    ``,
    `Summary:`,
    `Repository: ${detail.repo.full_name}`,
    `URL: ${detail.repo.html_url}`,
    `Branch: ${branch}`,
    `Stars: ${detail.repo.stargazers_count.toLocaleString()} | Forks: ${detail.repo.forks_count.toLocaleString()}`,
    `Description: ${detail.repo.description || "N/A"}`,
    `Files analyzed: ${validFiles.length} (${skippedCount} lower-priority text files skipped, ${skippedBinaryOrIgnored} binary/ignored)`,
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
  const estimatedTokens = estimateTokensForText(digestText);

  const includedFiles: GitingestFileEntry[] = validFiles.map((f) => ({
    path: f.path,
    chars: f.content.length,
    tokens: estimateTokensForText(f.content),
    truncated: f.truncated,
  }));

  const contextFit = [
    { model: "GPT-4o (128K)", limit: 128_000 },
    { model: "Claude (200K)", limit: 200_000 },
    { model: "Gemini (1M)", limit: 1_000_000 },
  ].map((m) => ({
    model: m.model,
    fits: estimatedTokens <= m.limit,
    pct: Math.min(100, Math.max(1, Math.round((estimatedTokens / m.limit) * 100))),
  }));

  return {
    repoFullName: detail.repo.full_name,
    branch,
    fileCount: validFiles.length,
    totalChars,
    estimatedTokens,
    treeSummary,
    digestText,
    includedFiles,
    skippedCount,
    skippedBinaryOrIgnored,
    contextFit,
  };
}

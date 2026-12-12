import { buildGitHubHeaders } from "./trending";
import type {
  GitHubCommitItem,
  GitHubContributor,
  GitHubRelease,
  GitHubRepo,
  GitHubRepoFullDetail,
  GitHubTreeNode,
} from "@/types/database";

const detailCache = new Map<string, { data: GitHubRepoFullDetail; expiresAt: number }>();
const DETAIL_TTL_MS = 10 * 60 * 1000;

export function parseGitHubRepoInput(raw: string): { owner: string; repo: string } | null {
  const trimmed = raw.trim().replace(/\.git$/i, "").replace(/\/+$/, "");
  if (!trimmed) return null;

  // Handle full URL like https://github.com/owner/repo/...
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("github.com/")) {
    try {
      const normalized = trimmed.startsWith("http") ? trimmed : `https://${trimmed}`;
      const url = new URL(normalized);
      if (!url.hostname.toLowerCase().includes("github.com")) return null;
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts.length >= 2) {
        return { owner: parts[0], repo: parts[1] };
      }
      return null;
    } catch {
      return null;
    }
  }

  // Handle owner/repo
  const parts = trimmed.split("/").filter(Boolean);
  if (parts.length === 2 && /^[a-zA-Z0-9_.-]+$/.test(parts[0]) && /^[a-zA-Z0-9_.-]+$/.test(parts[1])) {
    return { owner: parts[0], repo: parts[1] };
  }

  return null;
}

export async function fetchGitHubRepoFullDetail(
  owner: string,
  repoName: string
): Promise<{ data?: GitHubRepoFullDetail; error?: string; status?: number }> {
  const key = `${owner.toLowerCase()}/${repoName.toLowerCase()}`;
  const hit = detailCache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    return { data: hit.data };
  }

  const headers = buildGitHubHeaders();
  const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}`;

  try {
    const repoRes = await fetch(base, { headers, next: { revalidate: 600 } });
    const rateLimit = {
      limit: repoRes.headers.get("x-ratelimit-limit")
        ? Number(repoRes.headers.get("x-ratelimit-limit"))
        : null,
      remaining: repoRes.headers.get("x-ratelimit-remaining")
        ? Number(repoRes.headers.get("x-ratelimit-remaining"))
        : null,
      resetAt: repoRes.headers.get("x-ratelimit-reset")
        ? new Date(Number(repoRes.headers.get("x-ratelimit-reset")) * 1000).toISOString()
        : null,
    };

    if (!repoRes.ok) {
      if (repoRes.status === 404) {
        return { error: `Repository "${owner}/${repoName}" was not found on GitHub.`, status: 404 };
      }
      if (repoRes.status === 403 && rateLimit.remaining === 0) {
        return {
          error: "GitHub API rate limit reached. Add GITHUB_TOKEN in .env.local or try again shortly.",
          status: 429,
        };
      }
      return { error: `GitHub API returned status ${repoRes.status}.`, status: repoRes.status };
    }

    const repo = (await repoRes.json()) as GitHubRepo;
    const branch = repo.default_branch || "main";

    const [langRes, contribRes, commitsRes, releaseRes, readmeRes, treeRes] = await Promise.all([
      fetch(`${base}/languages`, { headers, next: { revalidate: 600 } }).catch(() => null),
      fetch(`${base}/contributors?per_page=8`, { headers, next: { revalidate: 600 } }).catch(() => null),
      fetch(`${base}/commits?per_page=6`, { headers, next: { revalidate: 600 } }).catch(() => null),
      fetch(`${base}/releases/latest`, { headers, next: { revalidate: 600 } }).catch(() => null),
      fetch(`${base}/readme`, { headers, next: { revalidate: 600 } }).catch(() => null),
      fetch(`${base}/git/trees/${encodeURIComponent(branch)}?recursive=1`, {
        headers,
        next: { revalidate: 600 },
      }).catch(() => null),
    ]);

    const languages =
      langRes && langRes.ok ? ((await langRes.json()) as Record<string, number>) : {};

    const contributors =
      contribRes && contribRes.ok
        ? ((await contribRes.json()) as GitHubContributor[])
        : [];

    let recentCommits: GitHubCommitItem[] = [];
    if (commitsRes && commitsRes.ok) {
      const rawCommits = (await commitsRes.json()) as {
        sha: string;
        html_url: string;
        commit: { message: string; author?: { name?: string; date?: string } };
      }[];
      recentCommits = (rawCommits || []).map((c) => ({
        sha: c.sha.slice(0, 7),
        message: c.commit.message.split("\n")[0],
        authorName: c.commit.author?.name || "Unknown",
        date: c.commit.author?.date || "",
        html_url: c.html_url,
      }));
    }

    const latestRelease =
      releaseRes && releaseRes.ok ? ((await releaseRes.json()) as GitHubRelease) : null;

    let readme: string | null = null;
    if (readmeRes && readmeRes.ok) {
      const readmeJson = (await readmeRes.json()) as { content?: string; encoding?: string };
      if (readmeJson.content && readmeJson.encoding === "base64") {
        readme = Buffer.from(readmeJson.content, "base64").toString("utf-8");
      }
    }

    let tree: GitHubTreeNode[] = [];
    let treeTruncated = false;
    if (treeRes && treeRes.ok) {
      const treeJson = (await treeRes.json()) as {
        tree?: { path: string; type: "blob" | "tree"; size?: number }[];
        truncated?: boolean;
      };
      treeTruncated = Boolean(treeJson.truncated);
      tree = (treeJson.tree || []).slice(0, 800).map((n) => ({
        path: n.path,
        type: n.type,
        size: n.size,
      }));
    }

    const detail: GitHubRepoFullDetail = {
      repo,
      languages,
      contributors: Array.isArray(contributors) ? contributors : [],
      recentCommits,
      latestRelease,
      readme,
      tree,
      treeTruncated,
      rateLimit,
    };

    detailCache.set(key, { data: detail, expiresAt: Date.now() + DETAIL_TTL_MS });
    return { data: detail };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Failed to fetch repository details.",
      status: 500,
    };
  }
}

export async function fetchGitHubFileContent(
  owner: string,
  repo: string,
  path: string
): Promise<{ content?: string; error?: string }> {
  try {
    const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/contents/${path.split("/").map(encodeURIComponent).join("/")}`;
    const res = await fetch(url, { headers: buildGitHubHeaders() });
    if (!res.ok) {
      return { error: `Unable to load file (${res.status}).` };
    }
    const data = (await res.json()) as { content?: string; encoding?: string; size?: number };
    if (data.size && data.size > 150_000) {
      return { error: "File is larger than 150 KB; view directly on GitHub." };
    }
    if (data.content && data.encoding === "base64") {
      return { content: Buffer.from(data.content, "base64").toString("utf-8") };
    }
    return { error: "Binary or directory entry cannot be previewed as text." };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to fetch file." };
  }
}

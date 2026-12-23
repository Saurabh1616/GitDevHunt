"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import { RepoDetailClient } from "@/components/github/repo-detail-client";
import { Button } from "@/components/ui/button";
import { buildDeterministicDiagram } from "@/lib/github/diagram-core";
import { buildRichCodeDiagram } from "@/lib/github/diagram-analyzer";
import type {
  GitDiagramResult,
  GitHubCommitItem,
  GitHubContributor,
  GitHubRelease,
  GitHubRepo,
  GitHubRepoFullDetail,
  GitHubTreeNode,
} from "@/types/database";

interface RepoDetailFallbackProps {
  owner: string;
  repo: string;
  serverResetAt?: string | null;
}

const GH_HEADERS = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
};

function buildRawUrl(owner: string, repo: string, branch: string, path: string): string {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  return `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/${encodeURIComponent(branch)}/${encodedPath}`;
}

async function fetchRawReadmeClient(
  owner: string,
  repo: string,
  branch: string
): Promise<string | null> {
  for (const name of ["README.md", "readme.md", "Readme.md"]) {
    try {
      const res = await fetch(buildRawUrl(owner, repo, branch, name));
      if (res.ok) {
        const text = await res.text();
        if (text.trim()) return text;
      }
    } catch {
      // Try next casing
    }
  }
  return null;
}

function formatReset(resetAt?: string | null): string {
  if (!resetAt) return "shortly";
  const mins = Math.ceil((new Date(resetAt).getTime() - Date.now()) / 60_000);
  if (!Number.isFinite(mins) || mins <= 1) return "shortly";
  return `in ~${mins} min`;
}

const CLIENT_CACHE_TTL_MS = 15 * 60 * 1000;

function readCachedRepo(key: string): { detail: GitHubRepoFullDetail; diagram: GitDiagramResult } | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      expiresAt: number;
      detail: GitHubRepoFullDetail;
      diagram: GitDiagramResult;
    };
    if (parsed && parsed.expiresAt > Date.now() && parsed.detail && parsed.diagram) {
      return { detail: parsed.detail, diagram: parsed.diagram };
    }
    sessionStorage.removeItem(key);
  } catch {
    // Ignore storage access/parse errors
  }
  return null;
}

function writeCachedRepo(key: string, detail: GitHubRepoFullDetail, diagram: GitDiagramResult) {
  try {
    sessionStorage.setItem(
      key,
      JSON.stringify({ expiresAt: Date.now() + CLIENT_CACHE_TTL_MS, detail, diagram })
    );
  } catch {
    // Ignore quota exceeded errors
  }
}

export function RepoDetailFallback({ owner, repo, serverResetAt }: RepoDetailFallbackProps) {
  const [detail, setDetail] = useState<GitHubRepoFullDetail | null>(null);
  const [diagram, setDiagram] = useState<GitDiagramResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const cacheKey = `devhunt:repo:v1:${owner.toLowerCase()}/${repo.toLowerCase()}`;

    async function load() {
      if (retryKey === 0) {
        const cached = readCachedRepo(cacheKey);
        if (cached) {
          setDetail(cached.detail);
          setDiagram(cached.diagram);
          setLoading(false);
          return;
        }
      }

      try {
        const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
          repo
        )}`;
        const repoRes = await fetch(base, { headers: GH_HEADERS });
        if (cancelled) return;

        const rateLimit = {
          limit: repoRes.headers.get("x-ratelimit-limit")
            ? Number(repoRes.headers.get("x-ratelimit-limit"))
            : null,
          remaining: repoRes.headers.get("x-ratelimit-remaining")
            ? Number(repoRes.headers.get("x-ratelimit-remaining"))
            : null,
          resetAt: repoRes.headers.get("x-ratelimit-reset")
            ? new Date(Number(repoRes.headers.get("x-ratelimit-reset")) * 1000).toISOString()
            : serverResetAt ?? null,
        };

        if (!repoRes.ok) {
          if (repoRes.status === 404) {
            setError(`Repository "${owner}/${repo}" was not found on GitHub.`);
            return;
          }
          if (repoRes.status === 429 || (repoRes.status === 403 && rateLimit.remaining === 0)) {
            setError(
              `GitHub API rate limit reached for your browser IP. Quota resets ${formatReset(
                rateLimit.resetAt
              )}.`
            );
            return;
          }
          setError(`GitHub API returned status ${repoRes.status}.`);
          return;
        }

        const repoData = (await repoRes.json()) as GitHubRepo;
        if (cancelled) return;
        const branch = repoData.default_branch || "main";

        const [langRes, contribRes, commitsRes, releaseRes, rawReadme, treeRes] = await Promise.all(
          [
            fetch(`${base}/languages`, { headers: GH_HEADERS }).catch(() => null),
            fetch(`${base}/contributors?per_page=8`, { headers: GH_HEADERS }).catch(() => null),
            fetch(`${base}/commits?per_page=6`, { headers: GH_HEADERS }).catch(() => null),
            fetch(`${base}/releases/latest`, { headers: GH_HEADERS }).catch(() => null),
            fetchRawReadmeClient(owner, repo, branch),
            fetch(`${base}/git/trees/${encodeURIComponent(branch)}?recursive=1`, {
              headers: GH_HEADERS,
            }).catch(() => null),
          ]
        );
        if (cancelled) return;

        const languages =
          langRes && langRes.ok ? ((await langRes.json()) as Record<string, number>) : {};

        const contributors =
          contribRes && contribRes.ok ? ((await contribRes.json()) as GitHubContributor[]) : [];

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

        if (cancelled) return;

        const loadedDetail: GitHubRepoFullDetail = {
          repo: repoData,
          languages,
          contributors: Array.isArray(contributors) ? contributors : [],
          recentCommits,
          latestRelease,
          readme: rawReadme,
          tree,
          treeTruncated,
          rateLimit,
        };

        setDetail(loadedDetail);
        const rich = await buildRichCodeDiagram(loadedDetail).catch(() => null);
        const finalDiagram = rich ? rich.diagram : buildDeterministicDiagram(loadedDetail);
        if (!cancelled) {
          setDiagram(finalDiagram);
          writeCachedRepo(cacheKey, loadedDetail, finalDiagram);
        }
      } catch {
        if (!cancelled) {
          setError(`Could not load ${owner}/${repo} from GitHub right now. Please try again.`);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [owner, repo, serverResetAt, retryKey]);

  const handleRetry = () => {
    setLoading(true);
    setError(null);
    setRetryKey((k) => k + 1);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
        <h1 className="text-xl font-semibold">Loading {owner}/{repo}</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Fetching repository metadata, file tree, and live architecture graph directly from GitHub.
        </p>
      </div>
    );
  }

  if (error || !detail || !diagram) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold">Repository Unavailable</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          {error || `Could not load ${owner}/${repo} from GitHub.`}
        </p>
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          <Button size="sm" onClick={handleRetry}>
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
          <Link href="/github">
            <Button size="sm" variant="secondary">Back to GitHub Radar</Button>
          </Link>
          <Link href="/diagram">
            <Button size="sm" variant="secondary">Try Another Repo</Button>
          </Link>
        </div>
      </div>
    );
  }

  return <RepoDetailClient detail={detail} initialDiagram={diagram} />;
}

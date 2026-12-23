"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  Cloud,
  FileText,
  FlaskConical,
  GitFork,
  Loader2,
  Network,
  RefreshCw,
  Rocket,
  Search,
  Shield,
  Star,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { GitHubRepoCard } from "@/components/projects/github-repo-card";
import { formatCompactNumber } from "@/lib/utils/url";
import type { GitHubRepo } from "@/types/database";

interface HomeClientProps {
  viralRepos: GitHubRepo[];
  risingRepos: GitHubRepo[];
  rateLimitRemaining: number | null;
  rateLimitLimit: number | null;
  error?: string;
}

type HomeTab = "viral" | "rising" | "devtools" | "ai" | "hidden" | "learning";

function parseRepoShortcut(input: string): string | null {
  const trimmed = input.trim().replace(/\.git$/i, "").replace(/\/+$/, "");
  if (trimmed.includes("github.com/")) {
    try {
      const normalized = trimmed.startsWith("http") ? trimmed : `https://${trimmed}`;
      const u = new URL(normalized);
      const parts = u.pathname.split("/").filter(Boolean);
      if (parts.length >= 2) return `${parts[0]}/${parts[1]}`;
    } catch {
      return null;
    }
  }
  const parts = trimmed.split("/").filter(Boolean);
  if (parts.length === 2 && /^[a-zA-Z0-9_.-]+$/.test(parts[0]) && /^[a-zA-Z0-9_.-]+$/.test(parts[1])) {
    return `${parts[0]}/${parts[1]}`;
  }
  return null;
}

export function HomeClient({
  viralRepos,
  risingRepos,
  rateLimitRemaining,
  rateLimitLimit,
  error,
}: HomeClientProps) {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState("");
  const [activeTab, setActiveTab] = useState<HomeTab>("viral");

  const [tabRepos, setTabRepos] = useState<Record<HomeTab, GitHubRepo[] | null>>({
    viral: viralRepos,
    rising: risingRepos,
    devtools: null,
    ai: null,
    hidden: null,
    learning: null,
  });
  const [tabError, setTabError] = useState<string>(error || "");
  const [loadingTab, setLoadingTab] = useState(false);
  const [autoSync, setAutoSync] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>("Just synced");
  const [newSyncCount, setNewSyncCount] = useState(0);
  const [quota, setQuota] = useState<{ remaining: number | null; limit: number | null }>({
    remaining: rateLimitRemaining,
    limit: rateLimitLimit,
  });

  const fetchTabRepos = async (tab: HomeTab, fresh = false) => {
    if (!fresh) setLoadingTab(true);
    else setSyncing(true);
    setTabError("");

    try {
      const presetParam = tab === "hidden" ? "hidden-gems" : tab;
      const periodParam =
        tab === "rising"
          ? "daily"
          : tab === "hidden"
          ? "monthly"
          : tab === "learning"
          ? "all"
          : "weekly";
      const qs = new URLSearchParams({
        preset: presetParam,
        period: periodParam,
        perPage: "9",
      });
      if (fresh) qs.set("fresh", "1");

      const res = await fetch(`/api/github/trending?${qs.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as {
          repos?: GitHubRepo[];
          error?: string;
          rateLimit?: { remaining: number | null; limit: number | null };
        };
        if (data.rateLimit) {
          setQuota({ remaining: data.rateLimit.remaining, limit: data.rateLimit.limit });
        }
        if (data.error) setTabError(data.error);
        if (data.repos && data.repos.length > 0) {
          const prevList = tabRepos[tab] || [];
          if (fresh && prevList.length > 0) {
            const existingIds = new Set(prevList.map((r) => r.id));
            setNewSyncCount(data.repos.filter((r) => !existingIds.has(r.id)).length);
          }
          setTabRepos((prev) => ({ ...prev, [tab]: data.repos! }));
          setLastSyncedAt(
            new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
          );
        } else if (!tabRepos[tab]) {
          setTabRepos((prev) => ({ ...prev, [tab]: [] }));
        }
      }
    } catch {
      setTabError("Failed to fetch repositories from GitHub.");
    } finally {
      setLoadingTab(false);
      setSyncing(false);
    }
  };

  const handleSelectTab = (tab: HomeTab) => {
    setActiveTab(tab);
    setNewSyncCount(0);
    if (tabRepos[tab] === null) {
      fetchTabRepos(tab, false);
    }
  };

  useEffect(() => {
    if (!autoSync) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchTabRepos(activeTab, false);
      }
    }, 900_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSync, activeTab]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const direct = parseRepoShortcut(searchInput);
    if (direct) {
      router.push(`/repo/${direct}`);
      return;
    }
    if (searchInput.trim()) {
      router.push(`/github?q=${encodeURIComponent(searchInput.trim())}`);
    } else {
      router.push("/github");
    }
  };

  const activeRepos = tabRepos[activeTab] || [];
  const liveBoard = ((tabRepos.rising && tabRepos.rising.length > 0)
    ? tabRepos.rising
    : tabRepos.viral || []
  ).slice(0, 5);

  return (
    <div>
      {/* HERO */}
      <section className="border-b border-[var(--border-subtle)] dot-grid-bg">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:py-16">
          <div className="grid gap-10 lg:grid-cols-12 items-start">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-mono text-[var(--text-secondary)]">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Live GitHub Feed · Edge Cached
              </div>

              <h1 className="text-3xl font-semibold tracking-[-0.03em] sm:text-5xl leading-[1.08] text-[var(--text-primary)]">
                Discover viral GitHub repos and inspect every layer.
              </h1>

              <p className="max-w-xl text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed">
                Track rising open-source tools as they break out, then inspect any repository with GitDiagram, Gitingest, Gitpod, GitMVP, Codecov CI, and OSV security scans.
              </p>

              <form
                onSubmit={handleSearch}
                className="flex flex-col sm:flex-row gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1.5"
              >
                <div className="relative flex-1 flex items-center">
                  <Search className="ml-2.5 h-4 w-4 text-[var(--text-secondary)] shrink-0" />
                  <input
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search topic (e.g. mcp, rust cli) or paste owner/repo..."
                    className="h-9 w-full bg-transparent px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none"
                  />
                </div>
                <Button type="submit" size="md" className="shrink-0">
                  {parseRepoShortcut(searchInput) ? "Open Workbench" : "Search GitHub"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </form>

              <div className="flex flex-wrap items-center gap-2.5">
                <Link href="/github">
                  <Button size="md" variant="secondary">
                    Explore Radar
                  </Button>
                </Link>
                <Link href="/diagram">
                  <Button size="md" variant="outline">
                    <Network className="h-3.5 w-3.5 text-emerald-500" />
                    GitDiagram Launcher
                  </Button>
                </Link>
                <div className="ml-auto hidden sm:flex items-center gap-4 text-xs font-mono text-[var(--text-secondary)]">
                  <span>{viralRepos.length + risingRepos.length} live viral</span>
                  <span>
                    quota {quota.remaining !== null ? `${quota.remaining}/${quota.limit}` : "ok"}
                  </span>
                </div>
              </div>
            </div>

            {/* Live GitHub Telemetry Table */}
            <div className="lg:col-span-5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-4 py-2.5">
                <span className="text-xs font-mono font-medium text-[var(--text-primary)]">
                  RISING LAST 48H
                </span>
                <Link
                  href="/github?preset=rising"
                  className="text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1"
                >
                  view all <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
              <div className="divide-y divide-[var(--border-subtle)]">
                {liveBoard.map((repo, idx) => (
                  <Link
                    key={repo.id}
                    href={`/repo/${repo.full_name}`}
                    prefetch={false}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-elevated)]/50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-4 font-mono text-xs text-[var(--text-secondary)]">
                        0{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                          {repo.full_name}
                        </div>
                        <div className="truncate text-[11px] text-[var(--text-secondary)]">
                          {repo.language || "Mixed"} · {repo.description || "GitHub repository"}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0 font-mono text-xs">
                      <span className="inline-flex items-center gap-1 text-[var(--text-primary)]">
                        <Star className="h-3 w-3 text-amber-500 fill-amber-500" />
                        {formatCompactNumber(repo.stargazers_count)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                        <GitFork className="h-3 w-3" />
                        {formatCompactNumber(repo.forks_count)}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {tabError && (
        <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
          <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-600 dark:text-amber-300">
            {tabError}
          </div>
        </div>
      )}

      {/* FEED SECTION */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
          <div className="flex flex-wrap items-center gap-1">
            {[
              { id: "viral", label: "Viral This Week" },
              { id: "rising", label: "Rising 48h" },
              { id: "devtools", label: "DevTools" },
              { id: "ai", label: "AI & Agents" },
              { id: "hidden", label: "Hidden Gems" },
              { id: "learning", label: "Learning" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => handleSelectTab(tab.id as HomeTab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  activeTab === tab.id
                    ? "bg-[var(--text-primary)] text-[var(--bg-canvas)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {lastSyncedAt}
            </span>
            {newSyncCount > 0 && (
              <span className="text-emerald-500">+{newSyncCount} new</span>
            )}
            <button
              onClick={() => setAutoSync((p) => !p)}
              className="hover:text-[var(--text-primary)] cursor-pointer"
            >
              Auto-sync: {autoSync ? "ON" : "OFF"}
            </button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => fetchTabRepos(activeTab, true)}
              disabled={syncing || loadingTab}
            >
              <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} />
              Sync
            </Button>
          </div>
        </div>

        {loadingTab ? (
          <div className="flex items-center justify-center gap-2 py-16 text-xs font-mono text-[var(--text-secondary)]">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
            Fetching {activeTab} repositories from GitHub...
          </div>
        ) : activeRepos.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {activeRepos.slice(0, 9).map((repo) => (
              <GitHubRepoCard key={repo.id} repo={repo} />
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-[var(--border-subtle)] p-10 text-center space-y-2 text-sm text-[var(--text-secondary)]">
            <p>
              {tabError || "No repositories returned for this filter right now."}
            </p>
            <Button size="sm" variant="outline" onClick={() => fetchTabRepos(activeTab, true)}>
              Retry Sync
            </Button>
          </div>
        )}

        <div className="flex justify-center pt-1">
          <Link href={`/github?preset=${activeTab === "hidden" ? "hidden-gems" : activeTab}`} prefetch={false}>
            <Button variant="outline" size="sm">
              View full {activeTab} feed
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </section>

      {/* INCLUDED WORKBENCH CAPABILITIES MATRIX */}
      <section className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/50">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">
                Included on every repository page
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Click any repository above or open an example to launch the full developer toolkit.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {["vercel/next.js", "excalidraw/excalidraw", "fastapi/fastapi", "ollama/ollama"].map(
                (slug) => (
                  <Link
                    key={slug}
                    href={`/repo/${slug}`}
                    prefetch={false}
                    className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-mono text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                  >
                    {slug}
                  </Link>
                )
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: Network,
                title: "GitDiagram",
                desc: "Interactive Mermaid architecture flowchart mapped directly to folders and files.",
              },
              {
                icon: FileText,
                title: "Gitingest",
                desc: "One-click LLM prompt digest with directory tree, source bundle & token count.",
              },
              {
                icon: Cloud,
                title: "Gitpod & Codespaces",
                desc: "Instant cloud IDE launchers, setup commands, and .gitpod.yml generator.",
              },
              {
                icon: Rocket,
                title: "GitMVP",
                desc: "Key entry files, 3-step local quick-run, and beginner-friendly architecture brief.",
              },
              {
                icon: FlaskConical,
                title: "Codecov & CI Health",
                desc: "Real test-to-source ratio, lint/coverage tooling audit, and GitHub Actions runs.",
              },
              {
                icon: Shield,
                title: "Snyk / OSV Security",
                desc: "Live CVE dependency scanning via OSV.dev plus SECURITY.md & lockfile hygiene.",
              },
            ].map((tool) => {
              const Icon = tool.icon;
              return (
                <div
                  key={tool.title}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-1.5"
                >
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <Icon className="h-4 w-4 text-emerald-500" />
                    {tool.title}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {tool.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RefreshCw, Search, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { GitHubRepoCard } from "@/components/projects/github-repo-card";
import type { GitHubTrendingResponse, RepoPreset } from "@/lib/github/trending";

const PRESET_TABS: { value: RepoPreset; label: string }[] = [
  { value: "viral", label: "Viral" },
  { value: "rising", label: "Rising 48h" },
  { value: "devtools", label: "Helpful DevTools" },
  { value: "ai", label: "Viral AI" },
  { value: "hidden-gems", label: "Hidden Gems" },
  { value: "learning", label: "Learning & Awesome" },
];

const LANGUAGE_FILTERS = [
  "All",
  "TypeScript",
  "Python",
  "JavaScript",
  "Rust",
  "Go",
  "C++",
  "Java",
  "AI/ML",
  "Web development",
];

const PERIOD_FILTERS = [
  { value: "daily", label: "Last 48 Hours" },
  { value: "weekly", label: "This Week" },
  { value: "monthly", label: "This Month" },
  { value: "all", label: "All Time (1k+ Stars)" },
];

export function GitHubClient({ initialData }: { initialData: GitHubTrendingResponse }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [data, setData] = useState<GitHubTrendingResponse>(initialData);
  const [preset, setPreset] = useState<RepoPreset>(
    (searchParams.get("preset") as RepoPreset) || "viral"
  );
  const [language, setLanguage] = useState(searchParams.get("language") || "All");
  const [period, setPeriod] = useState(searchParams.get("period") || "weekly");
  const [sort, setSort] = useState(searchParams.get("sort") || "stars");
  const [topic, setTopic] = useState(searchParams.get("topic") || "");
  const [query, setQuery] = useState(searchParams.get("q") || "");
  const [loading, setLoading] = useState(false);
  const [autoSync, setAutoSync] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>("Just synced");

  const runFetch = async (
    opts: {
      preset: RepoPreset;
      language: string;
      period: string;
      sort: string;
      topic: string;
      query: string;
    },
    fresh = false
  ) => {
    setLoading(true);
    const qs = new URLSearchParams();
    if (opts.preset) qs.set("preset", opts.preset);
    if (opts.language && opts.language !== "All") qs.set("language", opts.language);
    if (opts.period) qs.set("period", opts.period);
    if (opts.sort) qs.set("sort", opts.sort);
    if (opts.topic.trim()) qs.set("topic", opts.topic.trim());
    if (opts.query.trim()) qs.set("q", opts.query.trim());

    router.replace(`/github${qs.toString() ? `?${qs.toString()}` : ""}`, { scroll: false });

    try {
      const apiQs = new URLSearchParams(qs);
      if (fresh) apiQs.set("fresh", "1");
      const res = await fetch(`/api/github/trending?${apiQs.toString()}`);
      if (res.ok) {
        const next = (await res.json()) as GitHubTrendingResponse;
        setData(next);
        setLastSyncedAt(
          new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
        );
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const isDefault =
      preset === "viral" &&
      language === "All" &&
      period === "weekly" &&
      sort === "stars" &&
      !topic.trim() &&
      !query.trim();
    if (isDefault) return;

    let cancelled = false;
    const apiQs = new URLSearchParams();
    if (preset) apiQs.set("preset", preset);
    if (language && language !== "All") apiQs.set("language", language);
    if (period) apiQs.set("period", period);
    if (sort) apiQs.set("sort", sort);
    if (topic.trim()) apiQs.set("topic", topic.trim());
    if (query.trim()) apiQs.set("q", query.trim());

    fetch(`/api/github/trending?${apiQs.toString()}`)
      .then((res) => (res.ok ? (res.json() as Promise<GitHubTrendingResponse>) : null))
      .then((next) => {
        if (cancelled || !next) return;
        setData(next);
        setLastSyncedAt(
          new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
        );
      })
      .catch(() => {
        // Keep initial feed on transient fetch failure
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!autoSync) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        runFetch({ preset, language, period, sort, topic, query }, false);
      }
    }, 900_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSync, preset, language, period, sort, topic, query]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runFetch({ preset, language, period, sort, topic, query });
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono uppercase tracking-wider text-emerald-500">
            GitHub Radar
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-tight">Explore Repositories</h1>
          <p className="mt-1 text-xs sm:text-sm text-[var(--text-secondary)]">
            Filter viral launches, developer tools, AI agents, hidden gems, and learning resources.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Badge variant="emerald" className="font-mono">
            Synced {lastSyncedAt}
          </Badge>
          <button
            onClick={() => setAutoSync((p) => !p)}
            className="rounded-md border border-[var(--border-subtle)] px-2.5 py-1 font-mono text-[11px] hover:border-cyan-400/40 cursor-pointer"
          >
            Auto-sync: {autoSync ? "ON" : "OFF"}
          </button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => runFetch({ preset, language, period, sort, topic, query }, true)}
            disabled={loading}
          >
            <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
            Sync Now
          </Button>
          {data.rateLimit.remaining !== null && (
            <Badge variant="default" className="font-mono">
              <ShieldCheck className="h-3 w-3 text-emerald-400" />
              Quota: {data.rateLimit.remaining}/{data.rateLimit.limit}
            </Badge>
          )}
        </div>
      </div>

      {/* Curated Presets */}
      <div className="flex flex-wrap gap-2">
        {PRESET_TABS.map((tab) => (
          <button
            key={tab.value}
            onClick={() => {
              setPreset(tab.value);
              runFetch({ preset: tab.value, language, period, sort, topic, query });
            }}
            className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              preset === tab.value
                ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--bg-canvas)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search & Filter Controls */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4">
        <form onSubmit={handleFormSubmit} className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-secondary)]" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Keyword (e.g. mcp, vector, cli)..."
              className="pl-9"
            />
          </div>
          <div className="md:col-span-3">
            <Input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Topic (e.g. llm, devtools)..."
            />
          </div>
          <div className="md:col-span-2">
            <select
              value={period}
              onChange={(e) => {
                setPeriod(e.target.value);
                runFetch({ preset, language, period: e.target.value, sort, topic, query });
              }}
              className="h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm"
            >
              {PERIOD_FILTERS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3 flex gap-2">
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                runFetch({ preset, language, period, sort: e.target.value, topic, query });
              }}
              className="h-10 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-sm"
            >
              <option value="stars">Most Stars</option>
              <option value="forks">Most Forked</option>
              <option value="updated">Recently Active</option>
            </select>
            <Button type="submit" disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Scan
            </Button>
          </div>
        </form>

        <div className="flex flex-wrap gap-2">
          {LANGUAGE_FILTERS.map((lang) => (
            <button
              key={lang}
              onClick={() => {
                setLanguage(lang);
                runFetch({ preset, language: lang, period, sort, topic, query });
              }}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                language.toLowerCase() === lang.toLowerCase()
                  ? "border-emerald-500/50 bg-emerald-500/12 text-emerald-500 dark:text-emerald-400"
                  : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {lang}
            </button>
          ))}
        </div>
      </div>

      {data.error && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
          {data.error}
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-[var(--border-subtle)] p-12 text-center text-xs font-mono text-[var(--text-secondary)]">
          Scanning GitHub repositories for {preset}...
        </div>
      ) : data.repos.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.repos.map((repo) => (
            <GitHubRepoCard key={repo.id} repo={repo} />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] p-12 text-center text-sm text-[var(--text-secondary)]">
          No repositories matched this filter combination. Try switching presets or broadening the time window.
        </div>
      )}
    </div>
  );
}

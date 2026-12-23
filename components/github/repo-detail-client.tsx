"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookOpen,
  Calendar,
  ExternalLink,
  FileCode2,
  Folder,
  GitBranch,
  GitCommit,
  GitFork,
  Globe,
  Loader2,
  Scale,
  Search,
  Star,
  Tag,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { RepoWorkbench } from "@/components/github/repo-workbench";
import { formatCompactNumber, timeAgo } from "@/lib/utils/url";
import type { GitDiagramResult, GitHubRepoFullDetail } from "@/types/database";

interface RepoDetailClientProps {
  detail: GitHubRepoFullDetail;
  initialDiagram: GitDiagramResult;
}

const LANG_COLORS = [
  "bg-emerald-500",
  "bg-blue-500",
  "bg-amber-500",
  "bg-rose-500",
  "bg-zinc-400",
  "bg-sky-500",
];

export function RepoDetailClient({ detail, initialDiagram }: RepoDetailClientProps) {
  const { repo, languages, contributors, recentCommits, latestRelease, readme, tree } = detail;
  const [owner, repoName] = repo.full_name.split("/");

  // Interactive File Tree & Code Preview
  const [treeFilter, setTreeFilter] = useState("");
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string>("");
  const [fileError, setFileError] = useState<string>("");
  const [loadingFile, setLoadingFile] = useState(false);

  const languageStats = useMemo(() => {
    const entries = Object.entries(languages);
    const totalBytes = entries.reduce((acc, [, bytes]) => acc + bytes, 0);
    if (totalBytes === 0) return [];
    return entries.slice(0, 6).map(([name, bytes], idx) => ({
      name,
      pct: Math.max(0.5, Number(((bytes / totalBytes) * 100).toFixed(1))),
      color: LANG_COLORS[idx % LANG_COLORS.length],
    }));
  }, [languages]);

  const filteredTree = useMemo(() => {
    const q = treeFilter.trim().toLowerCase();
    const list = q ? tree.filter((n) => n.path.toLowerCase().includes(q)) : tree;
    return list.slice(0, 140);
  }, [tree, treeFilter]);

  const loadFile = async (path: string) => {
    setSelectedFile(path);
    setLoadingFile(true);
    setFileError("");
    setFileContent("");
    const branch = repo.default_branch || "HEAD";
    try {
      const res = await fetch(
        `/api/github/repo?owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(
          repoName
        )}&path=${encodeURIComponent(path)}&branch=${encodeURIComponent(branch)}`
      );
      const data = (await res.json()) as { content?: string; error?: string };
      if (!res.ok) {
        // Fallback directly to raw.githubusercontent.com in the browser if API proxy fails
        const encodedPath = path.split("/").map(encodeURIComponent).join("/");
        const rawRes = await fetch(
          `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(
            repoName
          )}/${encodeURIComponent(branch)}/${encodedPath}`
        );
        if (rawRes.ok) {
          const text = await rawRes.text();
          if (text.length > 150_000) {
            setFileError("File is larger than 150 KB; view directly on GitHub.");
          } else {
            setFileContent(text);
          }
        } else {
          setFileError(data.error || "Unable to preview file.");
        }
      } else {
        setFileContent(data.content || "");
      }
    } catch {
      setFileError("Network error loading file.");
    } finally {
      setLoadingFile(false);
    }
  };

  const handleSelectPath = (path: string) => {
    if (!path) return;
    setTreeFilter(path);
    const exactFile = tree.find((n) => n.path === path && n.type === "blob");
    if (exactFile) {
      loadFile(exactFile.path);
    }
    const el = document.getElementById("file-explorer");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 space-y-8">
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
        <div className="flex items-center gap-2">
          <Link href="/" className="hover:text-[var(--text-primary)]">
            Radar
          </Link>
          <span>/</span>
          <Link href="/github" className="hover:text-[var(--text-primary)]">
            GitHub
          </Link>
          <span>/</span>
          <span className="font-mono text-[var(--text-primary)]">{repo.full_name}</span>
        </div>
        {detail.rateLimit.remaining !== null && (
          <span className="font-mono text-[11px]">
            GitHub API Quota: {detail.rateLimit.remaining}/{detail.rateLimit.limit}
          </span>
        )}
      </div>

      {/* REPO HERO HEADER */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 sm:p-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          <div className="flex items-start gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={repo.owner.avatar_url}
              alt={repo.owner.login}
              className="h-16 w-16 rounded-2xl border border-[var(--border-subtle)] object-cover shrink-0"
            />
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  {repo.full_name}
                </h1>
                {repo.language && <Badge variant="violet">{repo.language}</Badge>}
                {latestRelease && (
                  <Badge variant="emerald" className="font-mono">
                    <Tag className="h-3 w-3" />
                    {latestRelease.tag_name}
                  </Badge>
                )}
              </div>
              <p className="max-w-3xl text-sm text-[var(--text-secondary)] leading-relaxed">
                {repo.description || "No repository description provided."}
              </p>

              {repo.topics.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {repo.topics.map((t) => (
                    <Link key={t} href={`/github?topic=${encodeURIComponent(t)}`} prefetch={false}>
                      <Badge variant="default" className="font-mono text-[11px] hover:border-cyan-400/40">
                        #{t}
                      </Badge>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {repo.homepage && (
              <a href={repo.homepage} target="_blank" rel="noopener noreferrer">
                <Button variant="secondary" size="sm">
                  <Globe className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  Website
                </Button>
              </a>
            )}
            <a href={repo.html_url} target="_blank" rel="noopener noreferrer">
              <Button size="sm">
                Open on GitHub
                <ExternalLink className="h-3.5 w-3.5" />
              </Button>
            </a>
          </div>
        </div>

        {/* Stat Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3">
            <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1">
              <Star className="h-3 w-3 text-amber-400" /> Stars
            </div>
            <div className="mt-1 font-mono text-lg font-semibold text-amber-300">
              {formatCompactNumber(repo.stargazers_count)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3">
            <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1">
              <GitFork className="h-3 w-3" /> Forks
            </div>
            <div className="mt-1 font-mono text-lg font-semibold">
              {formatCompactNumber(repo.forks_count)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3">
            <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1">
              <AlertCircle className="h-3 w-3" /> Open Issues
            </div>
            <div className="mt-1 font-mono text-lg font-semibold">
              {formatCompactNumber(repo.open_issues_count)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3">
            <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1">
              <Scale className="h-3 w-3" /> License
            </div>
            <div className="mt-1 font-mono text-sm font-semibold truncate">
              {repo.license?.spdx_id || "None"}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3">
            <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1">
              <GitBranch className="h-3 w-3" /> Branch
            </div>
            <div className="mt-1 font-mono text-sm font-semibold truncate">
              {repo.default_branch || "main"}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3">
            <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1">
              <Calendar className="h-3 w-3" /> Last Push
            </div>
            <div className="mt-1 font-mono text-sm font-semibold">
              {timeAgo(repo.pushed_at || repo.updated_at)}
            </div>
          </div>
        </div>

        {/* Language Breakdown Bar */}
        {languageStats.length > 0 && (
          <div className="space-y-2">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              {languageStats.map((l) => (
                <div
                  key={l.name}
                  style={{ width: `${l.pct}%` }}
                  className={l.color}
                  title={`${l.name}: ${l.pct}%`}
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-[var(--text-secondary)]">
              {languageStats.map((l) => (
                <span key={l.name} className="inline-flex items-center gap-1.5 font-mono">
                  <span className={`h-2 w-2 rounded-full ${l.color}`} />
                  {l.name} {l.pct}%
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* ALL-IN-ONE DEVELOPER WORKBENCH: GitDiagram, Gitingest, Gitpod, GitMVP, Codecov, Snyk */}
      <RepoWorkbench
        detail={detail}
        initialDiagram={initialDiagram}
        onSelectPath={handleSelectPath}
      />

      {/* INTERACTIVE FILE TREE EXPLORER & CODE VIEWER */}
      <section
        id="file-explorer"
        className="grid gap-6 lg:grid-cols-12 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
      >
        <div className="lg:col-span-5 space-y-3">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Folder className="h-4 w-4 text-[var(--text-secondary)]" />
            Repository Tree ({tree.length} entries)
          </h2>

          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <Input
              value={treeFilter}
              onChange={(e) => setTreeFilter(e.target.value)}
              placeholder="Filter files or folders..."
              className="h-9 pl-8 text-xs font-mono"
            />
          </div>

          <div className="max-h-[420px] overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[#090b10] p-2 space-y-0.5">
            {filteredTree.map((node) => (
              <button
                key={node.path}
                onClick={() => {
                  if (node.type === "blob") {
                    loadFile(node.path);
                  } else {
                    setTreeFilter(`${node.path}/`);
                  }
                }}
                className={`flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs font-mono transition-colors cursor-pointer ${
                  selectedFile === node.path
                    ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] font-medium"
                    : "text-zinc-300 hover:bg-white/5"
                }`}
              >
                {node.type === "tree" ? (
                  <Folder className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                ) : (
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                )}
                <span className="truncate">{node.path}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-mono text-[var(--text-secondary)] truncate">
              {selectedFile || "Select a file from the tree or click a GitDiagram node to inspect code"}
            </h3>
            {selectedFile && (
              <a
                href={`https://github.com/${owner}/${repoName}/blob/${repo.default_branch || "main"}/${selectedFile}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-emerald-500 hover:underline shrink-0"
              >
                View on GitHub →
              </a>
            )}
          </div>

          <div className="h-[462px] overflow-auto rounded-lg border border-[var(--border-subtle)] bg-[#09090b] p-4">
            {loadingFile ? (
              <div className="flex h-full items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
                Loading {selectedFile}...
              </div>
            ) : fileError ? (
              <p className="text-xs text-rose-400">{fileError}</p>
            ) : selectedFile ? (
              <pre className="text-xs font-mono leading-relaxed text-zinc-200 whitespace-pre-wrap">
                {fileContent}
              </pre>
            ) : (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-[var(--text-secondary)] space-y-2">
                <FileCode2 className="h-6 w-6 text-[var(--text-secondary)]" />
                <p>Click any file in the left tree (such as README.md or package.json) to inspect its contents.</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* CONTRIBUTORS, RECENT COMMITS & README */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="lg:col-span-5 space-y-6">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Users className="h-4 w-4 text-[var(--text-secondary)]" />
              Top Contributors
            </h2>
            {contributors.length > 0 ? (
              <div className="grid grid-cols-2 gap-2.5">
                {contributors.map((c) => (
                  <a
                    key={c.id}
                    href={c.html_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-2 hover:border-[var(--border-strong)] transition-colors"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.avatar_url} alt={c.login} className="h-7 w-7 rounded-full" />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium">{c.login}</div>
                      <div className="text-[10px] font-mono text-[var(--text-secondary)]">
                        {c.contributions} commits
                      </div>
                    </div>
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">Contributor list unavailable.</p>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-4">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <GitCommit className="h-4 w-4 text-[var(--text-secondary)]" />
              Recent Commits
            </h2>
            {recentCommits.length > 0 ? (
              <div className="space-y-2.5">
                {recentCommits.map((cm) => (
                  <a
                    key={cm.sha}
                    href={cm.html_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-2.5 hover:border-[var(--border-strong)] transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-emerald-500 dark:text-emerald-400">
                      <span>{cm.sha}</span>
                      <span className="text-[var(--text-secondary)]">
                        {cm.date ? timeAgo(cm.date) : ""}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-[var(--text-primary)]">{cm.message}</p>
                    <span className="text-[10px] text-[var(--text-secondary)]">{cm.authorName}</span>
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">Commit history unavailable.</p>
            )}
          </div>
        </section>

        <section className="lg:col-span-7 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[var(--text-secondary)]" />
              README.md
            </h2>
            <a
              href={`${repo.html_url}#readme`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-emerald-500 hover:underline"
            >
              Read Formatted on GitHub →
            </a>
          </div>
          {readme ? (
            <pre className="max-h-[600px] overflow-auto whitespace-pre-wrap rounded-xl border border-[var(--border-subtle)] bg-[#080a10] p-4 text-xs font-mono leading-relaxed text-slate-200">
              {readme.slice(0, 12000)}
            </pre>
          ) : (
            <p className="text-xs text-[var(--text-secondary)]">No README.md found in this repository.</p>
          )}
        </section>
      </div>
    </div>
  );
}

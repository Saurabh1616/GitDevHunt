import React from "react";
import Link from "next/link";
import { ArrowUpRight, GitFork, Network, Star } from "lucide-react";
import { formatCompactNumber, timeAgo } from "@/lib/utils/url";
import type { GitHubRepo } from "@/types/database";

const LANG_DOT: Record<string, string> = {
  TypeScript: "bg-blue-400",
  JavaScript: "bg-yellow-400",
  Python: "bg-emerald-400",
  Rust: "bg-orange-400",
  Go: "bg-sky-400",
  "C++": "bg-rose-400",
  Java: "bg-amber-500",
};

export function GitHubRepoCard({ repo }: { repo: GitHubRepo }) {
  const detailHref = `/repo/${repo.full_name}`;
  const diagramHref = `/repo/${repo.full_name}#diagram`;
  const dotClass = (repo.language && LANG_DOT[repo.language]) || "bg-zinc-400";

  return (
    <article className="group flex flex-col justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-colors duration-150 hover:border-[var(--border-strong)]">
      <div>
        <div className="flex items-start justify-between gap-3">
          <Link href={detailHref} prefetch={false} className="flex items-center gap-2.5 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={repo.owner.avatar_url}
              alt={repo.owner.login}
              className="h-8 w-8 rounded-md border border-[var(--border-subtle)] object-cover shrink-0"
            />
            <div className="min-w-0">
              <h3 className="truncate text-sm font-medium text-[var(--text-primary)] group-hover:underline decoration-zinc-500 underline-offset-4">
                {repo.full_name}
              </h3>
              <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                {timeAgo(repo.pushed_at || repo.updated_at)}
              </span>
            </div>
          </Link>

          <span className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-xs font-mono text-[var(--text-primary)] shrink-0">
            <Star className="h-3 w-3 text-amber-500 fill-amber-500" />
            {formatCompactNumber(repo.stargazers_count)}
          </span>
        </div>

        <Link href={detailHref} prefetch={false} className="mt-3 block">
          <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
            {repo.description || "No description provided."}
          </p>
        </Link>
      </div>

      <div className="mt-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
          {repo.language && (
            <span className="inline-flex items-center gap-1.5 font-mono text-[var(--text-primary)]">
              <span className={`h-2 w-2 rounded-full ${dotClass}`} />
              {repo.language}
            </span>
          )}
          <span className="inline-flex items-center gap-1 font-mono">
            <GitFork className="h-3 w-3" />
            {formatCompactNumber(repo.forks_count)}
          </span>
          {repo.topics.slice(0, 2).map((topic) => (
            <Link
              key={topic}
              href={`/github?topic=${encodeURIComponent(topic)}`}
              prefetch={false}
              className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono text-[10px] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              {topic}
            </Link>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
          <div className="flex items-center gap-1.5">
            <Link
              href={detailHref}
              prefetch={false}
              className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors"
            >
              Inspect
            </Link>
            <Link
              href={diagramHref}
              prefetch={false}
              className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-emerald-500/40 hover:text-emerald-500 dark:hover:text-emerald-400 transition-colors"
            >
              <Network className="h-3 w-3" />
              Diagram
            </Link>
          </div>

          <a
            href={repo.html_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            title="Open on GitHub"
          >
            GitHub
            <ArrowUpRight className="h-3 w-3" />
          </a>
        </div>
      </div>
    </article>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Compass,
  Flame,
  GitBranch,
  Network,
  Search,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";

const QUICK_ROUTES = [
  { label: "Viral Repos This Week", href: "/github?preset=viral", icon: Flame, shortcut: "V" },
  { label: "Rising Today (Last 48h)", href: "/github?preset=rising", icon: Compass, shortcut: "R" },
  { label: "Helpful Developer Tools", href: "/github?preset=devtools", icon: Wrench, shortcut: "D" },
  { label: "Viral AI & Agents", href: "/github?preset=ai", icon: Sparkles, shortcut: "A" },
  { label: "Hidden GitHub Gems", href: "/github?preset=hidden-gems", icon: GitBranch, shortcut: "H" },
  { label: "Starter & Learning Repos", href: "/github?preset=learning", icon: BookOpen, shortcut: "L" },
  { label: "GitDiagram Visualizer", href: "/diagram", icon: Network, shortcut: "G" },
];

function parseQuickRepo(input: string): string | null {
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

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const router = useRouter();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    const onOpenEvent = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("devhunt:open-cmd", onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("devhunt:open-cmd", onOpenEvent);
    };
  }, []);

  if (!open) return null;

  const directRepo = parseQuickRepo(query);

  const navigate = (href: string) => {
    setOpen(false);
    setQuery("");
    router.push(href);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 backdrop-blur-xs pt-24 px-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--text-secondary)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                if (directRepo) {
                  navigate(`/repo/${directRepo}`);
                } else if (query.trim()) {
                  navigate(`/github?q=${encodeURIComponent(query.trim())}`);
                }
              }
            }}
            placeholder="Paste owner/repo (e.g. vercel/next.js) or search GitHub..."
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
          />
          <button
            onClick={() => setOpen(false)}
            className="rounded p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            aria-label="Close command palette"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 space-y-2">
          {directRepo && (
            <button
              onClick={() => navigate(`/repo/${directRepo}`)}
              className="flex w-full items-center justify-between rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-left text-sm hover:bg-emerald-500/15 cursor-pointer"
            >
              <span className="flex items-center gap-2 font-medium text-emerald-500 dark:text-emerald-400">
                <Network className="h-4 w-4" />
                Open Workbench &amp; GitDiagram for <span className="font-mono">{directRepo}</span>
              </span>
              <span className="text-xs font-mono">↵</span>
            </button>
          )}

          {query.trim() && !directRepo && (
            <button
              onClick={() => navigate(`/github?q=${encodeURIComponent(query.trim())}`)}
              className="flex w-full items-center justify-between rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-left text-sm hover:border-[var(--border-strong)] cursor-pointer"
            >
              <span className="flex items-center gap-2 text-[var(--text-primary)]">
                <Search className="h-4 w-4 text-[var(--text-secondary)]" />
                Search GitHub for &ldquo;{query.trim()}&rdquo;
              </span>
              <span className="text-xs font-mono text-[var(--text-secondary)]">↵</span>
            </button>
          )}

          <div>
            <div className="px-2 py-1 text-[11px] font-mono uppercase tracking-wider text-[var(--text-secondary)]">
              Views
            </div>
            <div className="space-y-0.5">
              {QUICK_ROUTES.filter((r) =>
                r.label.toLowerCase().includes(query.toLowerCase())
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.href}
                    onClick={() => navigate(item.href)}
                    className="flex w-full items-center justify-between rounded-md px-3 py-2 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 text-[var(--text-secondary)]" />
                      {item.label}
                    </span>
                    <span className="text-[11px] font-mono text-[var(--text-secondary)]">
                      {item.shortcut}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

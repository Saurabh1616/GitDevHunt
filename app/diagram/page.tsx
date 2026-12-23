"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, GitBranch, Network, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

const FEATURED_EXAMPLES = [
  { slug: "vercel/next.js", label: "Next.js", tag: "TypeScript" },
  { slug: "excalidraw/excalidraw", label: "Excalidraw", tag: "React / Canvas" },
  { slug: "fastapi/fastapi", label: "FastAPI", tag: "Python" },
  { slug: "ollama/ollama", label: "Ollama", tag: "Go / C++" },
  { slug: "biomejs/biome", label: "Biome", tag: "Rust" },
  { slug: "langchain-ai/langgraph", label: "LangGraph", tag: "AI Agents" },
];

function parseRepo(raw: string): string | null {
  const trimmed = raw.trim().replace(/\.git$/i, "").replace(/\/+$/, "");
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

export default function DiagramLauncherPage() {
  const router = useRouter();
  const [input, setInput] = useState("");
  const [error, setError] = useState("");

  const handleOpen = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseRepo(input);
    if (!parsed) {
      setError("Enter a valid GitHub repo as owner/repo or https://github.com/owner/repo");
      return;
    }
    setError("");
    router.push(`/repo/${parsed}#diagram`);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 space-y-10">
      <div className="text-center space-y-3">
        <div className="mx-auto inline-flex items-center gap-2 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-mono text-[var(--text-secondary)]">
          <Network className="h-3.5 w-3.5 text-emerald-500" />
          GitDiagram &amp; Repo Workbench
        </div>
        <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">
          Inspect Any GitHub Repository
        </h1>
        <p className="mx-auto max-w-xl text-sm text-[var(--text-secondary)]">
          Paste any public GitHub repository URL or <code className="font-mono">owner/repo</code> to open its GitDiagram architecture map, Gitingest LLM digest, Gitpod launcher, GitMVP brief, Codecov test audit, and Snyk/OSV CVE scan.
        </p>
      </div>

      <form
        onSubmit={handleOpen}
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 space-y-3 shadow-xl"
      >
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-secondary)]" />
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="https://github.com/vercel/next.js or fastapi/fastapi"
              className="pl-9 font-mono"
              required
            />
          </div>
          <Button type="submit" size="lg">
            Generate Diagram
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
        {error && <p className="text-xs text-rose-400">{error}</p>}
      </form>

      <div className="space-y-4">
        <h2 className="text-xs font-mono uppercase tracking-wider text-[var(--text-secondary)]">
          Instant Examples
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
          {FEATURED_EXAMPLES.map((item) => (
            <Link
              key={item.slug}
              href={`/repo/${item.slug}#diagram`}
              prefetch={false}
              className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 hover:border-[var(--border-strong)] transition-colors"
            >
              <div>
                <div className="text-sm font-medium flex items-center gap-1.5">
                  <GitBranch className="h-3.5 w-3.5 text-emerald-500" />
                  {item.label}
                </div>
                <div className="mt-0.5 text-xs font-mono text-[var(--text-secondary)]">
                  {item.slug}
                </div>
              </div>
              <Badge variant="violet">{item.tag}</Badge>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

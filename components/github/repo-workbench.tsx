"use client";

import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FlaskConical,
  Loader2,
  Network,
  Play,
  Rocket,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Wand2,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { GitDiagramViewer } from "@/components/github/git-diagram-viewer";
import type {
  GitDiagramResult,
  GitHubRepoFullDetail,
  RepoAISummary,
} from "@/types/database";
import type { GitingestResult } from "@/lib/github/gitingest";
import type { SecurityScanResult } from "@/lib/github/security-scan";
import type { QualityAuditResult } from "@/lib/github/quality-audit";

type WorkbenchTab =
  | "diagram"
  | "gitingest"
  | "gitpod"
  | "gitmvp"
  | "codecov"
  | "snyk";

interface RepoWorkbenchProps {
  detail: GitHubRepoFullDetail;
  initialDiagram: GitDiagramResult;
  onSelectPath: (path: string) => void;
}

export function RepoWorkbench({
  detail,
  initialDiagram,
  onSelectPath,
}: RepoWorkbenchProps) {
  const { repo, languages, readme, tree } = detail;
  const [owner, repoName] = repo.full_name.split("/");

  const [tab, setTab] = useState<WorkbenchTab>("diagram");

  // Gitingest state
  const [ingest, setIngest] = useState<GitingestResult | null>(null);
  const [ingestLoading, setIngestLoading] = useState(false);
  const [ingestError, setIngestError] = useState("");
  const [extFilter, setExtFilter] = useState("");
  const [excludePattern, setExcludePattern] = useState("");
  const [copiedDigest, setCopiedDigest] = useState(false);

  // Quality / Codecov / Gitpod / GitMVP Audit state
  const [audit, setAudit] = useState<QualityAuditResult | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState("");

  // Snyk / OSV Security state
  const [security, setSecurity] = useState<SecurityScanResult | null>(null);
  const [securityLoading, setSecurityLoading] = useState(false);
  const [securityError, setSecurityError] = useState("");

  // AI / GitMVP Breakdown state
  const [summary, setSummary] = useState<RepoAISummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [beginnerMode, setBeginnerMode] = useState(false);

  // Clipboard helpers
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const loadAuditIfNeeded = async () => {
    if (audit || auditLoading) return;
    setAuditLoading(true);
    setAuditError("");
    try {
      const res = await fetch("/api/github/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner, repo: repoName }),
      });
      const data = (await res.json()) as { audit?: QualityAuditResult; error?: string };
      if (!res.ok) setAuditError(data.error || "Unable to audit repository.");
      else if (data.audit) setAudit(data.audit);
    } catch {
      setAuditError("Network error running repository audit.");
    } finally {
      setAuditLoading(false);
    }
  };

  const runSecurityScan = async (force = false) => {
    if ((security && !force) || securityLoading) return;
    setSecurityLoading(true);
    setSecurityError("");
    try {
      const res = await fetch("/api/github/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner, repo: repoName }),
      });
      const data = (await res.json()) as { scan?: SecurityScanResult; error?: string };
      if (!res.ok) setSecurityError(data.error || "Security scan failed.");
      else if (data.scan) setSecurity(data.scan);
    } catch {
      setSecurityError("Network error running OSV security scan.");
    } finally {
      setSecurityLoading(false);
    }
  };

  const runGitingest = async () => {
    setIngestLoading(true);
    setIngestError("");
    try {
      const res = await fetch("/api/github/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner,
          repo: repoName,
          maxFiles: 18,
          includeExtensions: extFilter
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          excludePattern: excludePattern.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { ingest?: GitingestResult; error?: string };
      if (!res.ok) setIngestError(data.error || "Failed to generate digest.");
      else if (data.ingest) setIngest(data.ingest);
    } catch {
      setIngestError("Network error generating Gitingest.");
    } finally {
      setIngestLoading(false);
    }
  };

  const generateBreakdown = async () => {
    setSummaryLoading(true);
    try {
      const res = await fetch("/api/ai/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: repo.full_name,
          description: repo.description,
          language: repo.language,
          languages: Object.keys(languages),
          topics: repo.topics,
          stars: repo.stargazers_count,
          forks: repo.forks_count,
          topPaths: tree.slice(0, 35).map((n) => n.path),
          readmeExcerpt: readme ? readme.slice(0, 2600) : "",
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { summary: RepoAISummary };
        setSummary(data.summary);
      }
    } finally {
      setSummaryLoading(false);
    }
  };

  const handleTabSwitch = (nextTab: WorkbenchTab) => {
    setTab(nextTab);
    if (nextTab === "gitpod" || nextTab === "codecov" || nextTab === "gitmvp") {
      loadAuditIfNeeded();
    }
    if (nextTab === "gitmvp" && !summary && !summaryLoading) {
      generateBreakdown();
    }
    if (nextTab === "snyk") {
      runSecurityScan();
    }
  };

  const downloadDigest = () => {
    if (!ingest) return;
    const blob = new Blob([ingest.digestText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${owner}-${repoName}-gitingest.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tabs: { id: WorkbenchTab; label: string; sub: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: "diagram", label: "GitDiagram", sub: "Architecture", icon: Network },
    { id: "gitingest", label: "Gitingest", sub: "LLM Prompt", icon: FileText },
    { id: "gitpod", label: "Gitpod & IDE", sub: "Cloud Launch", icon: Cloud },
    { id: "gitmvp", label: "GitMVP", sub: "Quick-Start", icon: Rocket },
    { id: "codecov", label: "Codecov & CI", sub: "Tests & Runs", icon: FlaskConical },
    { id: "snyk", label: "Snyk / OSV", sub: "CVE Security", icon: Shield },
  ];

  return (
    <section className="space-y-4">
      {/* Workbench Tab Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleTabSwitch(item.id)}
              className={`flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                active
                  ? "border-[var(--text-primary)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? "text-emerald-500" : "text-[var(--text-secondary)]"}`} />
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold">{item.label}</div>
                <div className="truncate text-[10px] font-mono opacity-75">{item.sub}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* 1. GITDIAGRAM TAB */}
      {tab === "diagram" && (
        <GitDiagramViewer
          owner={owner}
          repo={repoName}
          defaultBranch={repo.default_branch || "main"}
          initialDiagram={initialDiagram}
          onSelectPath={onSelectPath}
        />
      )}

      {/* 2. GITINGEST TAB */}
      {tab === "gitingest" && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-emerald-500">
                <FileText className="h-3.5 w-3.5" />
                Gitingest
              </div>
              <h2 className="mt-1 text-xl font-bold">
                LLM-Ready Repository Digest
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Pack the ASCII directory tree, README, manifests, and top source files into a single prompt-ready text file with token estimation.
              </p>
            </div>
            <Button onClick={runGitingest} disabled={ingestLoading}>
              {ingestLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              {ingestLoading ? "Ingesting Repo..." : ingest ? "Regenerate Digest" : "Generate Digest"}
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              value={extFilter}
              onChange={(e) => setExtFilter(e.target.value)}
              placeholder="Include extensions (optional, e.g. .ts,.tsx,.py)"
              className="text-xs font-mono"
            />
            <Input
              value={excludePattern}
              onChange={(e) => setExcludePattern(e.target.value)}
              placeholder="Exclude path pattern (optional, e.g. test, docs)"
              className="text-xs font-mono"
            />
          </div>

          {ingestError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
              {ingestError}
            </div>
          )}

          {ingest ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5">
                <div className="flex flex-wrap gap-3 text-xs font-mono">
                  <Badge variant="violet">{ingest.fileCount} files packed</Badge>
                  <Badge variant="cyan">~{ingest.estimatedTokens.toLocaleString()} tokens</Badge>
                  <Badge variant="default">{ingest.totalChars.toLocaleString()} chars</Badge>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="cyan"
                    onClick={async () => {
                      await navigator.clipboard.writeText(ingest.digestText);
                      setCopiedDigest(true);
                      setTimeout(() => setCopiedDigest(false), 1800);
                    }}
                  >
                    {copiedDigest ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedDigest ? "Copied Digest!" : "Copy for LLM"}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={downloadDigest}>
                    <Download className="h-3.5 w-3.5" />
                    Download .txt
                  </Button>
                </div>
              </div>

              <pre className="max-h-[460px] overflow-auto rounded-xl border border-[var(--border-subtle)] bg-[#080a10] p-4 text-xs font-mono leading-relaxed text-slate-200 whitespace-pre-wrap">
                {ingest.digestText.slice(0, 60000)}
              </pre>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-8 text-center text-xs text-[var(--text-secondary)]">
              Click <strong>Generate Digest</strong> to pull key source files and create an LLM-ready prompt bundle for Claude, ChatGPT, or Cursor.
            </div>
          )}
        </div>
      )}

      {/* 3. GITPOD & CLOUD WORKSPACES TAB */}
      {tab === "gitpod" && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-6">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-emerald-500">
              <Cloud className="h-3.5 w-3.5" />
              Gitpod &amp; Cloud IDEs
            </div>
            <h2 className="mt-1 text-xl font-bold">Instant Dev Environment &amp; Clone Commands</h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Launch this repository directly in a cloud workspace or copy tailored local setup commands.
            </p>
          </div>

          {auditLoading && (
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-500" /> Inspecting manifests...
            </div>
          )}
          {auditError && <p className="text-xs text-rose-300">{auditError}</p>}

          {audit && (
            <div className="space-y-6">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <a href={audit.gitpodUrl} target="_blank" rel="noopener noreferrer">
                  <Button className="w-full justify-between" variant="default">
                    <span className="flex items-center gap-2">
                      <Play className="h-3.5 w-3.5" /> Open in Gitpod
                    </span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Button>
                </a>
                <a href={audit.codespacesUrl} target="_blank" rel="noopener noreferrer">
                  <Button className="w-full justify-between" variant="cyan">
                    <span className="flex items-center gap-2">
                      <Cloud className="h-3.5 w-3.5" /> Codespaces
                    </span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Button>
                </a>
                <a href={audit.githubDevUrl} target="_blank" rel="noopener noreferrer">
                  <Button className="w-full justify-between" variant="secondary">
                    <span className="flex items-center gap-2">
                      <Terminal className="h-3.5 w-3.5" /> github.dev
                    </span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Button>
                </a>
                <a href={audit.stackblitzUrl} target="_blank" rel="noopener noreferrer">
                  <Button className="w-full justify-between" variant="outline">
                    <span>StackBlitz</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Button>
                </a>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                    Local Setup Commands
                  </h3>
                  {[
                    { key: "clone", label: "Git Clone", cmd: audit.setupCommands.clone },
                    { key: "gh", label: "GitHub CLI", cmd: audit.setupCommands.ghCli },
                    ...(audit.setupCommands.install
                      ? [{ key: "install", label: "Install", cmd: audit.setupCommands.install }]
                      : []),
                    ...(audit.setupCommands.devOrTest
                      ? [{ key: "dev", label: "Run / Test", cmd: audit.setupCommands.devOrTest }]
                      : []),
                  ].map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2 rounded border border-[var(--border-subtle)] bg-[#09090b] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono text-[var(--text-secondary)]">
                          {item.label}
                        </div>
                        <code className="block truncate text-xs font-mono text-emerald-400">
                          {item.cmd}
                        </code>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => copyText(item.key, item.cmd)}
                      >
                        {copiedKey === item.key ? (
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                      {audit.hasExistingGitpodYml ? ".gitpod.yml Detected" : "Suggested .gitpod.yml"}
                    </h3>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => copyText("gitpod-yml", audit.generatedGitpodYml)}
                    >
                      {copiedKey === "gitpod-yml" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      Copy
                    </Button>
                  </div>
                  <pre className="rounded-lg border border-[var(--border-subtle)] bg-[#090b10] p-3 text-xs font-mono text-slate-200 overflow-x-auto">
                    {audit.generatedGitpodYml}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. GITMVP TAB */}
      {tab === "gitmvp" && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-emerald-500">
                <Rocket className="h-3.5 w-3.5" />
                GitMVP Brief
              </div>
              <h2 className="mt-1 text-xl font-bold">Understand &amp; Use This Repo Fast</h2>
            </div>

            <div className="flex gap-2">
              {summary && (
                <Button
                  size="sm"
                  variant={beginnerMode ? "cyan" : "secondary"}
                  onClick={() => setBeginnerMode((p) => !p)}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Explain Like I&apos;m a Beginner
                </Button>
              )}
              <Button size="sm" onClick={generateBreakdown} disabled={summaryLoading}>
                {summaryLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {summary ? "Refresh Brief" : "Generate Brief"}
              </Button>
            </div>
          </div>

          {summary && (
            <div className="space-y-4">
              {beginnerMode && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-1.5">
                  <div className="text-xs font-mono uppercase tracking-wider text-emerald-500 dark:text-emerald-400">
                    Explain Like I&apos;m a Beginner
                  </div>
                  <p className="text-sm leading-relaxed">{summary.beginnerExplanation}</p>
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                    What It Does
                  </h3>
                  <p className="text-sm text-[var(--text-secondary)]">{summary.simpleExplanation}</p>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                    Why Developers Star &amp; Use It
                  </h3>
                  <p className="text-sm text-[var(--text-secondary)]">{summary.whyViralOrHelpful}</p>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider">Key Features</h3>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[var(--text-secondary)]">
                    {summary.keyFeatures.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider">Getting Started</h3>
                  <ul className="list-disc pl-4 space-y-1 text-xs text-[var(--text-secondary)]">
                    {summary.gettingStartedTips.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {audit && (
            <div className="grid gap-4 md:grid-cols-2 pt-2">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                  Key Entry-Point Files to Read First
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {audit.mvpInsights.entryPoints.map((ep) => (
                    <button
                      key={ep}
                      onClick={() => onSelectPath(ep)}
                      className="rounded border border-[var(--border-subtle)] bg-[#09090b] px-2 py-1 font-mono text-xs text-emerald-400 hover:border-[var(--border-strong)] cursor-pointer"
                    >
                      {ep}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                  3-Step Local Quick-Run
                </h3>
                <ol className="list-decimal pl-4 space-y-1 text-xs font-mono text-slate-200">
                  {audit.mvpInsights.runSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5. CODECOV & CI HEALTH TAB */}
      {tab === "codecov" && (
        <div className="rounded-2xl border border-emerald-500/30 bg-[var(--bg-surface)] p-6 space-y-6">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-emerald-400">
              <FlaskConical className="h-3.5 w-3.5" />
              Codecov-Style Test &amp; CI Health Audit
            </div>
            <h2 className="mt-1 text-xl font-bold">Testing, Coverage Config &amp; GitHub Actions</h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Real metrics inspected directly from repository test files, CI workflows, coverage configs, and live GitHub Actions runs.
            </p>
          </div>

          {auditLoading && (
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" /> Auditing test files &amp; CI runs...
            </div>
          )}

          {audit && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">Test Files Found</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-emerald-300">
                    {audit.testFilesCount}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">Source Files</div>
                  <div className="mt-1 font-mono text-2xl font-bold">{audit.sourceFilesCount}</div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">Test-to-Source Ratio</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-[var(--text-primary)]">
                    {audit.testRatioPct}%
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">CI Workflows</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-[var(--text-primary)]">
                    {audit.ciWorkflows.length}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Badge variant={audit.hasCodecovConfig || audit.codecovBadgeDetected ? "emerald" : "default"}>
                  {audit.hasCodecovConfig || audit.codecovBadgeDetected
                    ? "Codecov Configured / Badged"
                    : "No Codecov Config Detected"}
                </Badge>
                <Badge variant={audit.hasLinterOrTypecheck ? "cyan" : "default"}>
                  {audit.hasLinterOrTypecheck ? "Linter / Typecheck Present" : "No Linter Config Detected"}
                </Badge>
                {audit.detectedTooling.map((tool) => (
                  <Badge key={tool} variant="violet" className="font-mono">
                    {tool}
                  </Badge>
                ))}
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5">
                    <Activity className="h-3.5 w-3.5 text-emerald-400" />
                    Recent GitHub Actions Runs
                  </h3>
                  {audit.recentWorkflowRuns.length > 0 ? (
                    <div className="space-y-2">
                      {audit.recentWorkflowRuns.map((run) => (
                        <a
                          key={run.id}
                          href={run.html_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[#090b10] px-3 py-2 text-xs hover:border-cyan-400/40"
                        >
                          <span className="truncate font-medium">{run.name}</span>
                          <Badge
                            variant={
                              run.conclusion === "success"
                                ? "emerald"
                                : run.conclusion === "failure"
                                ? "rose"
                                : "amber"
                            }
                          >
                            {run.conclusion || run.status}
                          </Badge>
                        </a>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--text-secondary)]">
                      No public GitHub Actions workflow runs found.
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider">
                    Sample Test Files
                  </h3>
                  {audit.testFilesSample.length > 0 ? (
                    <div className="space-y-1 max-h-48 overflow-y-auto">
                      {audit.testFilesSample.map((tf) => (
                        <button
                          key={tf}
                          onClick={() => onSelectPath(tf)}
                          className="block w-full truncate text-left rounded bg-[#090b10] px-2.5 py-1 font-mono text-[11px] text-emerald-300 hover:bg-white/5 cursor-pointer"
                        >
                          {tf}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--text-secondary)]">
                      No test files matched standard test paths in the indexed tree.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 6. SNYK / OSV SECURITY SCANNER TAB */}
      {tab === "snyk" && (
        <div className="rounded-2xl border border-amber-500/30 bg-[var(--bg-surface)] p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-amber-400">
                <Shield className="h-3.5 w-3.5" />
                Snyk-Style Dependency &amp; CVE Scanner (OSV.dev)
              </div>
              <h2 className="mt-1 text-xl font-bold">
                Vulnerability &amp; Security Hygiene Audit
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Parses pinned dependencies from root manifests and queries the live OSV.dev advisory database for known CVEs.
              </p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => runSecurityScan(true)} disabled={securityLoading}>
              {securityLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
              Re-scan
            </Button>
          </div>

          {securityLoading && (
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
              Querying OSV.dev vulnerability database...
            </div>
          )}
          {securityError && <p className="text-xs text-rose-300">{securityError}</p>}

          {security && (
            <div className="space-y-6">
              <div className="flex flex-wrap gap-2">
                <Badge variant="violet" className="font-mono">
                  {security.dependenciesCount} pinned deps scanned
                </Badge>
                {security.ecosystemsScanned.map((eco) => (
                  <Badge key={eco} variant="cyan" className="font-mono">
                    {eco}
                  </Badge>
                ))}
                <Badge variant={security.vulnerabilities.length === 0 ? "emerald" : "rose"}>
                  {security.vulnerabilities.length === 0
                    ? "0 Known CVEs Found in Pinned Versions"
                    : `${security.vulnerabilities.length} Advisories Detected`}
                </Badge>
              </div>

              {/* Hygiene checks */}
              <div className="grid gap-3 sm:grid-cols-2">
                {security.hygieneChecks.map((chk) => (
                  <div
                    key={chk.label}
                    className="flex items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5"
                  >
                    {chk.passed ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="text-xs font-semibold">{chk.label}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">{chk.detail}</div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Vulnerabilities */}
              {security.osvError && (
                <p className="text-xs text-amber-300">{security.osvError}</p>
              )}

              {security.vulnerabilities.length > 0 ? (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                    <ShieldAlert className="h-4 w-4" />
                    Reported Advisories
                  </h3>
                  {security.vulnerabilities.map((v, i) => (
                    <a
                      key={`${v.id}-${i}`}
                      href={v.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block rounded-xl border border-rose-500/25 bg-rose-500/5 p-3.5 hover:border-rose-400/50 transition-colors"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-rose-200">
                          {v.packageName}@{v.version} ({v.ecosystem}) — {v.id}
                        </span>
                        <Badge variant="rose">{v.severity}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">{v.summary}</p>
                    </a>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-xs text-emerald-200 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>
                    {security.dependenciesCount > 0
                      ? "No OSV advisories matched the pinned dependency versions in root manifests."
                      : "No pinned SemVer dependencies found in root package.json / requirements.txt / go.mod."}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

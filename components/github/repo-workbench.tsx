"use client";

import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  FlaskConical,
  KeyRound,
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
  const [maxFiles, setMaxFiles] = useState<number>(24);
  const [extFilter, setExtFilter] = useState("");
  const [excludePattern, setExcludePattern] = useState("");
  const [ingestView, setIngestView] = useState<"digest" | "tree" | "files">("digest");
  const [copiedDigest, setCopiedDigest] = useState(false);

  // Quality / Codecov / Gitpod / GitMVP Audit state
  const [audit, setAudit] = useState<QualityAuditResult | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState("");
  const [configView, setConfigView] = useState<"gitpod" | "devcontainer">("gitpod");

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
          maxFiles,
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
          topPaths: tree.slice(0, 60).map((n) => n.path),
          readmeExcerpt: readme ? readme.slice(0, 3500) : "",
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

  const tabs: {
    id: WorkbenchTab;
    label: string;
    sub: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "diagram", label: "GitDiagram", sub: "Code Graph", icon: Network },
    { id: "gitingest", label: "Gitingest", sub: "LLM Prompt", icon: FileText },
    { id: "gitpod", label: "Gitpod & IDE", sub: "Cloud Launch", icon: Cloud },
    { id: "gitmvp", label: "GitMVP", sub: "Quick-Start", icon: Rocket },
    { id: "codecov", label: "Codecov & CI", sub: "Tests & Runs", icon: FlaskConical },
    { id: "snyk", label: "Snyk / OSV", sub: "CVE Security", icon: Shield },
  ];

  const severityBadgeVariant = (sev: string): "rose" | "amber" | "default" | "cyan" => {
    if (sev === "CRITICAL" || sev === "HIGH") return "rose";
    if (sev === "MODERATE") return "amber";
    return "default";
  };

  const gradeColor = (grade: string) => {
    if (grade === "A") return "text-emerald-500 border-emerald-500/40 bg-emerald-500/10";
    if (grade === "B") return "text-cyan-400 border-cyan-500/40 bg-cyan-500/10";
    if (grade === "C") return "text-amber-400 border-amber-500/40 bg-amber-500/10";
    return "text-rose-400 border-rose-500/40 bg-rose-500/10";
  };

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
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active ? "text-emerald-500" : "text-[var(--text-secondary)]"
                }`}
              />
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
          key={`${owner}/${repoName}`}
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
              <h2 className="mt-1 text-xl font-bold">LLM-Ready Repository Digest</h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Generates a real indented ASCII directory tree, prioritized source code, token estimates, and model context-window fit.
              </p>
            </div>
            <Button onClick={runGitingest} disabled={ingestLoading}>
              {ingestLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="h-4 w-4" />
              )}
              {ingestLoading
                ? "Ingesting Repo..."
                : ingest
                ? "Regenerate Digest"
                : "Generate Digest"}
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              value={extFilter}
              onChange={(e) => setExtFilter(e.target.value)}
              placeholder="Include extensions (e.g. .ts,.tsx,.py)"
              className="text-xs font-mono"
            />
            <Input
              value={excludePattern}
              onChange={(e) => setExcludePattern(e.target.value)}
              placeholder="Exclude globs (e.g. *.test.ts, docs/**)"
              className="text-xs font-mono"
            />
            <div className="flex items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5">
              <span className="text-[11px] font-mono text-[var(--text-secondary)] shrink-0">
                Max files:
              </span>
              <select
                value={maxFiles}
                onChange={(e) => setMaxFiles(Number(e.target.value))}
                className="w-full bg-transparent text-xs font-mono outline-none cursor-pointer"
              >
                <option value={12}>12 files</option>
                <option value={24}>24 files (recommended)</option>
                <option value={36}>36 files</option>
                <option value={45}>45 files (deep)</option>
              </select>
            </div>
          </div>

          {ingestError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400">
              {ingestError}
            </div>
          )}

          {ingest ? (
            <div className="space-y-4">
              {/* Summary + Context Fit */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <Badge variant="violet">{ingest.fileCount} files packed</Badge>
                  <Badge variant="cyan">~{ingest.estimatedTokens.toLocaleString()} tokens</Badge>
                  <Badge variant="default">{ingest.totalChars.toLocaleString()} chars</Badge>
                  {ingest.skippedCount > 0 && (
                    <Badge variant="amber">{ingest.skippedCount} skipped</Badge>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="cyan"
                    onClick={async () => {
                      await navigator.clipboard.writeText(ingest.digestText);
                      setCopiedDigest(true);
                      setTimeout(() => setCopiedDigest(false), 1800);
                    }}
                  >
                    {copiedDigest ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedDigest ? "Copied Digest!" : "Copy for LLM"}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={downloadDigest}>
                    <Download className="h-3.5 w-3.5" />
                    Download .txt
                  </Button>
                </div>
              </div>

              {/* LLM Context Window Fit */}
              <div className="grid gap-2.5 sm:grid-cols-3">
                {ingest.contextFit.map((m) => (
                  <div
                    key={m.model}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span>{m.model}</span>
                      <span className={m.fits ? "text-emerald-500" : "text-rose-400"}>
                        {m.fits ? `${m.pct}% used` : "Exceeds"}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                      <div
                        className={`h-full ${m.fits ? "bg-emerald-500" : "bg-rose-500"}`}
                        style={{ width: `${Math.min(100, m.pct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Sub-views */}
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  variant={ingestView === "digest" ? "default" : "outline"}
                  onClick={() => setIngestView("digest")}
                >
                  Full Digest
                </Button>
                <Button
                  size="sm"
                  variant={ingestView === "tree" ? "default" : "outline"}
                  onClick={() => setIngestView("tree")}
                >
                  ASCII Tree
                </Button>
                <Button
                  size="sm"
                  variant={ingestView === "files" ? "default" : "outline"}
                  onClick={() => setIngestView("files")}
                >
                  Included Files ({ingest.includedFiles.length})
                </Button>
              </div>

              {ingestView === "digest" && (
                <div className="space-y-1.5">
                  <pre className="max-h-[460px] overflow-auto rounded-xl border border-[var(--border-subtle)] bg-[#080a10] p-4 text-xs font-mono leading-relaxed text-slate-200 whitespace-pre-wrap">
                    {ingest.digestText.slice(0, 80000)}
                  </pre>
                  {ingest.digestText.length > 80000 && (
                    <p className="text-[11px] font-mono text-[var(--text-secondary)]">
                      Preview shows first 80,000 chars — Copy or Download includes all{" "}
                      {ingest.totalChars.toLocaleString()} chars.
                    </p>
                  )}
                </div>
              )}

              {ingestView === "tree" && (
                <pre className="max-h-[460px] overflow-auto rounded-xl border border-[var(--border-subtle)] bg-[#080a10] p-4 text-xs font-mono leading-relaxed text-emerald-300">
                  {`└── ${repoName}/\n${ingest.treeSummary
                    .split("\n")
                    .map((l) => `    ${l}`)
                    .join("\n")}`}
                </pre>
              )}

              {ingestView === "files" && (
                <div className="max-h-[460px] overflow-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 divide-y divide-[var(--border-subtle)]">
                  {ingest.includedFiles.map((f) => (
                    <button
                      key={f.path}
                      onClick={() => onSelectPath(f.path)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-xs font-mono hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2 truncate text-[var(--text-primary)]">
                        <FileCode2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                        {f.path}
                        {f.truncated && <Badge variant="amber">truncated</Badge>}
                      </span>
                      <span className="shrink-0 text-[var(--text-secondary)]">
                        ~{f.tokens.toLocaleString()} tok · {(f.chars / 1000).toFixed(1)}k chars
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-8 text-center text-xs text-[var(--text-secondary)]">
              Click <strong>Generate Digest</strong> to build a real indented ASCII tree and pack
              the highest-signal source files for Claude, ChatGPT, Gemini, or Cursor.
            </div>
          )}
        </div>
      )}

      {/* 3. GITPOD & CLOUD WORKSPACES TAB */}
      {tab === "gitpod" && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-emerald-500">
                <Cloud className="h-3.5 w-3.5" />
                Gitpod &amp; Cloud IDEs
              </div>
              <h2 className="mt-1 text-xl font-bold">
                Instant Dev Environment &amp; Clone Commands
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Framework-aware workspace configs, real detected ports, required env vars, and one-click cloud editors.
              </p>
            </div>
            {audit && (
              <div className="flex flex-wrap gap-2">
                <Badge variant="cyan" className="font-mono">
                  {audit.detectedFramework}
                </Badge>
                {audit.detectedPort && (
                  <Badge variant="violet" className="font-mono">
                    Port :{audit.detectedPort}
                  </Badge>
                )}
              </div>
            )}
          </div>

          {auditLoading && (
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-500" /> Inspecting manifests,
              framework &amp; env files...
            </div>
          )}
          {auditError && <p className="text-xs text-rose-400">{auditError}</p>}

          {audit && (
            <div className="space-y-6">
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                <a href={audit.gitpodUrl} target="_blank" rel="noopener noreferrer">
                  <Button className="w-full justify-between" variant="default" size="sm">
                    <span className="flex items-center gap-1.5">
                      <Play className="h-3.5 w-3.5" /> Gitpod
                    </span>
                    <ExternalLink className="h-3 w-3" />
                  </Button>
                </a>
                <a href={audit.codespacesUrl} target="_blank" rel="noopener noreferrer">
                  <Button className="w-full justify-between" variant="cyan" size="sm">
                    <span className="flex items-center gap-1.5">
                      <Cloud className="h-3.5 w-3.5" /> Codespaces
                    </span>
                    <ExternalLink className="h-3 w-3" />
                  </Button>
                </a>
                <a href={audit.vscodeDevUrl} target="_blank" rel="noopener noreferrer">
                  <Button className="w-full justify-between" variant="secondary" size="sm">
                    <span className="flex items-center gap-1.5">
                      <Terminal className="h-3.5 w-3.5" /> vscode.dev
                    </span>
                    <ExternalLink className="h-3 w-3" />
                  </Button>
                </a>
                <a href={audit.githubDevUrl} target="_blank" rel="noopener noreferrer">
                  <Button className="w-full justify-between" variant="secondary" size="sm">
                    <span>github.dev</span>
                    <ExternalLink className="h-3 w-3" />
                  </Button>
                </a>
                <a href={audit.stackblitzUrl} target="_blank" rel="noopener noreferrer">
                  <Button className="w-full justify-between" variant="outline" size="sm">
                    <span>StackBlitz</span>
                    <ExternalLink className="h-3 w-3" />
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
                    ...(audit.setupCommands.docker
                      ? [{ key: "docker", label: "Docker", cmd: audit.setupCommands.docker }]
                      : []),
                  ].map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2 rounded border border-[var(--border-subtle)] bg-[#09090b] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono text-zinc-400">{item.label}</div>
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
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        variant={configView === "gitpod" ? "default" : "outline"}
                        onClick={() => setConfigView("gitpod")}
                      >
                        {audit.hasExistingGitpodYml ? ".gitpod.yml ✓" : ".gitpod.yml"}
                      </Button>
                      <Button
                        size="sm"
                        variant={configView === "devcontainer" ? "default" : "outline"}
                        onClick={() => setConfigView("devcontainer")}
                      >
                        devcontainer.json
                      </Button>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        copyText(
                          configView,
                          configView === "gitpod"
                            ? audit.generatedGitpodYml
                            : audit.generatedDevcontainerJson
                        )
                      }
                    >
                      {copiedKey === configView ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      Copy
                    </Button>
                  </div>
                  <pre className="max-h-64 overflow-auto rounded-lg border border-[var(--border-subtle)] bg-[#090b10] p-3 text-xs font-mono text-slate-200">
                    {configView === "gitpod"
                      ? audit.generatedGitpodYml
                      : audit.generatedDevcontainerJson}
                  </pre>
                </div>
              </div>

              {audit.envVars.length > 0 && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-4 space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                    Detected Environment Variables (.env.example)
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {audit.envVars.map((env) => (
                      <Badge key={env} variant="amber" className="font-mono text-[10px]">
                        {env}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. GITMVP TAB */}
      {tab === "gitmvp" && (
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-emerald-500">
                  <Rocket className="h-3.5 w-3.5" />
                  GitMVP Brief
                </span>
                {summary && (
                  <Badge variant="cyan" className="font-mono text-[10px]">
                    {summary.generatedBy === "ai"
                      ? `AI · ${summary.provider}`
                      : "Live README & Code Brief"}
                  </Badge>
                )}
              </div>
              <h2 className="mt-1 text-xl font-bold">Understand &amp; Use This Repo Fast</h2>
            </div>

            <div className="flex flex-wrap gap-2">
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

          {summaryLoading && !summary && (
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
              Analyzing README, scripts, and entry routes...
            </div>
          )}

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
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {summary.simpleExplanation}
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                    Why Developers Star &amp; Use It
                  </h3>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {summary.whyViralOrHelpful}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider">Key Features</h3>
                  <ul className="list-disc pl-4 space-y-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
                    {summary.keyFeatures.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider">Getting Started</h3>
                  <ul className="list-disc pl-4 space-y-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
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
                  Local Quick-Run
                </h3>
                <ol className="list-decimal pl-4 space-y-1 text-xs font-mono text-[var(--text-primary)]">
                  {audit.mvpInsights.runSteps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>

              {audit.packageScripts.length > 0 && (
                <div className="md:col-span-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                    Available Manifest Scripts
                  </h3>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {audit.packageScripts.map((sc) => (
                      <div
                        key={sc.name}
                        className="rounded border border-[var(--border-subtle)] bg-[#09090b] px-3 py-2 text-xs font-mono"
                      >
                        <div className="text-emerald-400 font-semibold">{sc.name}</div>
                        <div className="truncate text-zinc-400 text-[11px]">{sc.command}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 5. CODECOV & CI HEALTH TAB */}
      {tab === "codecov" && (
        <div className="rounded-2xl border border-emerald-500/30 bg-[var(--bg-surface)] p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-emerald-500">
                <FlaskConical className="h-3.5 w-3.5" />
                Codecov &amp; CI Health Audit
              </div>
              <h2 className="mt-1 text-xl font-bold">
                Testing, Coverage Config &amp; GitHub Actions
              </h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Parses real workflow YAML jobs, last 15 GitHub Actions runs, pass rate, runtime duration, and coverage tooling.
              </p>
            </div>
            {audit && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-center shrink-0">
                <div className="text-[10px] font-mono uppercase text-emerald-500">CI Score</div>
                <div className="font-mono text-2xl font-bold text-emerald-400">
                  {audit.healthScore}/100
                </div>
              </div>
            )}
          </div>

          {auditLoading && (
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" /> Parsing workflow YAMLs
              &amp; Actions run history...
            </div>
          )}

          {audit && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">Test Files</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-emerald-400">
                    {audit.testFilesCount}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">Source Files</div>
                  <div className="mt-1 font-mono text-2xl font-bold">{audit.sourceFilesCount}</div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">Test Ratio</div>
                  <div className="mt-1 font-mono text-2xl font-bold">{audit.testRatioPct}%</div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">CI Pass Rate</div>
                  <div className="mt-1 font-mono text-2xl font-bold text-emerald-400">
                    {audit.ciPassRatePct !== null ? `${audit.ciPassRatePct}%` : "N/A"}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5">
                  <div className="text-[11px] text-[var(--text-secondary)]">Avg Run Time</div>
                  <div className="mt-1 font-mono text-2xl font-bold">
                    {audit.avgRunDurationSec !== null ? `${audit.avgRunDurationSec}s` : "N/A"}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Badge variant={audit.hasCoverageTooling ? "emerald" : "default"}>
                  {audit.hasCoverageTooling
                    ? "Coverage Tooling Detected"
                    : "No Coverage Config Detected"}
                </Badge>
                <Badge variant={audit.hasLinterOrTypecheck ? "cyan" : "default"}>
                  {audit.hasLinterOrTypecheck
                    ? "Linter / Typecheck Present"
                    : "No Linter Config Detected"}
                </Badge>
                {audit.detectedTooling.map((tool) => (
                  <Badge key={tool} variant="violet" className="font-mono">
                    {tool}
                  </Badge>
                ))}
              </div>

              {/* Parsed Workflows */}
              {audit.workflowSummaries.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider">
                    Parsed CI Workflows (.github/workflows)
                  </h3>
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {audit.workflowSummaries.map((wf) => (
                      <button
                        key={wf.path}
                        onClick={() => onSelectPath(wf.path)}
                        className="text-left rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-3 space-y-2 hover:border-emerald-500/40 cursor-pointer"
                      >
                        <div className="text-xs font-semibold truncate">{wf.name}</div>
                        <div className="text-[10px] font-mono text-[var(--text-secondary)] truncate">
                          {wf.path}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {wf.capabilities.map((cap) => (
                            <Badge key={cap} variant="emerald" className="text-[10px] font-mono">
                              {cap}
                            </Badge>
                          ))}
                          {wf.triggers.map((tr) => (
                            <Badge key={tr} variant="default" className="text-[10px] font-mono">
                              on:{tr}
                            </Badge>
                          ))}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-4 space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5">
                    <Activity className="h-3.5 w-3.5 text-emerald-400" />
                    Recent GitHub Actions Runs
                  </h3>
                  {audit.recentWorkflowRuns.length > 0 ? (
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {audit.recentWorkflowRuns.map((run) => (
                        <a
                          key={run.id}
                          href={run.html_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[#090b10] px-3 py-2 text-xs hover:border-emerald-400/40"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium text-zinc-100">{run.name}</div>
                            <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-400">
                              {run.head_branch && <span>{run.head_branch}</span>}
                              {run.head_sha && <span>{run.head_sha}</span>}
                              {typeof run.durationSec === "number" && (
                                <span className="inline-flex items-center gap-0.5">
                                  <Clock className="h-2.5 w-2.5" />
                                  {run.durationSec}s
                                </span>
                              )}
                            </div>
                          </div>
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
                    <div className="space-y-1 max-h-64 overflow-y-auto">
                      {audit.testFilesSample.map((tf) => (
                        <button
                          key={tf}
                          onClick={() => onSelectPath(tf)}
                          className="block w-full truncate text-left rounded bg-[#090b10] px-2.5 py-1.5 font-mono text-[11px] text-emerald-300 hover:bg-white/5 cursor-pointer"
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
                Scans root &amp; monorepo manifests, queries OSV.dev, and hydrates full CVE summaries, CVSS severities, fixed versions, and upgrade commands.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {security && (
                <div
                  className={`flex items-center gap-2 rounded-lg border px-3.5 py-1.5 font-mono ${gradeColor(
                    security.grade
                  )}`}
                >
                  <span className="text-2xl font-bold leading-none">{security.grade}</span>
                  <span className="text-[11px] leading-tight">
                    <div>{security.score}/100</div>
                    <div className="opacity-75">score</div>
                  </span>
                </div>
              )}
              <Button
                size="sm"
                variant="secondary"
                onClick={() => runSecurityScan(true)}
                disabled={securityLoading}
              >
                {securityLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                Re-scan
              </Button>
            </div>
          </div>

          {securityLoading && (
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
              Querying OSV.dev and hydrating full CVE advisories...
            </div>
          )}
          {securityError && <p className="text-xs text-rose-400">{securityError}</p>}

          {security && (
            <div className="space-y-6">
              <div className="flex flex-wrap gap-2">
                <Badge variant="violet" className="font-mono">
                  {security.dependenciesCount} deps scanned
                </Badge>
                {security.manifestsScanned.map((m) => (
                  <Badge key={m} variant="default" className="font-mono">
                    {m}
                  </Badge>
                ))}
                {security.ecosystemsScanned.map((eco) => (
                  <Badge key={eco} variant="cyan" className="font-mono">
                    {eco}
                  </Badge>
                ))}
                {security.severityCounts.critical > 0 && (
                  <Badge variant="rose">{security.severityCounts.critical} Critical</Badge>
                )}
                {security.severityCounts.high > 0 && (
                  <Badge variant="rose">{security.severityCounts.high} High</Badge>
                )}
                {security.severityCounts.moderate > 0 && (
                  <Badge variant="amber">{security.severityCounts.moderate} Moderate</Badge>
                )}
                {security.severityCounts.low > 0 && (
                  <Badge variant="default">{security.severityCounts.low} Low</Badge>
                )}
              </div>

              {/* Hygiene checks */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {security.hygieneChecks.map((chk) => (
                  <div
                    key={chk.label}
                    className="flex items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5"
                  >
                    {chk.passed ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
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
              {security.osvError && <p className="text-xs text-amber-300">{security.osvError}</p>}

              {security.vulnerabilities.length > 0 ? (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-400 flex items-center gap-1.5">
                    <ShieldAlert className="h-4 w-4" />
                    Reported Advisories ({security.vulnerabilities.length})
                  </h3>
                  {security.vulnerabilities.map((v, i) => (
                    <div
                      key={`${v.id}-${i}`}
                      className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <a
                          href={v.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono text-xs font-semibold text-rose-400 hover:underline flex items-center gap-1.5"
                        >
                          {v.packageName}@{v.version} ({v.ecosystem}) — {v.id}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        <div className="flex items-center gap-1.5">
                          {v.fixedVersion && (
                            <Badge variant="emerald" className="font-mono text-[10px]">
                              Fix: {v.fixedVersion}
                            </Badge>
                          )}
                          <Badge variant={severityBadgeVariant(v.severity)}>{v.severity}</Badge>
                        </div>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                        {v.summary}
                      </p>
                      {v.fixCommand && (
                        <div className="flex items-center justify-between gap-2 rounded border border-[var(--border-subtle)] bg-[#09090b] px-2.5 py-1.5">
                          <code className="text-[11px] font-mono text-emerald-400 truncate">
                            {v.fixCommand}
                          </code>
                          <button
                            onClick={() => copyText(`fix-${i}`, v.fixCommand!)}
                            className="text-[10px] font-mono text-zinc-400 hover:text-zinc-100 cursor-pointer shrink-0 flex items-center gap-1"
                          >
                            {copiedKey === `fix-${i}` ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-400" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" /> Copy fix
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 text-xs text-emerald-500 dark:text-emerald-300 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>
                    {security.dependenciesCount > 0
                      ? `0 known OSV advisories matched across ${security.dependenciesCount} dependencies in ${security.manifestsScanned.join(", ")}.`
                      : "No pinned SemVer dependencies found in detected manifests (package.json, requirements.txt, pyproject.toml, go.mod, Cargo.toml)."}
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

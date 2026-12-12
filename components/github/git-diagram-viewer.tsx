"use client";

import React, { useEffect, useId, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Maximize2,
  Network,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { GitDiagramResult } from "@/types/database";

interface GitDiagramViewerProps {
  owner: string;
  repo: string;
  defaultBranch: string;
  initialDiagram: GitDiagramResult;
  onSelectPath?: (path: string) => void;
}

export function GitDiagramViewer({
  owner,
  repo,
  defaultBranch,
  initialDiagram,
  onSelectPath,
}: GitDiagramViewerProps) {
  const reactId = useId().replace(/:/g, "");
  const [diagram, setDiagram] = useState<GitDiagramResult>(initialDiagram);
  const [svgHtml, setSvgHtml] = useState<string>("");
  const [renderError, setRenderError] = useState<string>("");
  const [zoom, setZoom] = useState<number>(1);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [selectedNodePath, setSelectedNodePath] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    import("mermaid")
      .then(async (mod) => {
        const mermaid = mod.default;
        mermaid.initialize({
          startOnLoad: false,
          theme: "dark",
          securityLevel: "loose",
          flowchart: {
            curve: "basis",
            htmlLabels: true,
            padding: 14,
          },
          themeVariables: {
            primaryColor: "#18181b",
            primaryTextColor: "#fafafa",
            primaryBorderColor: "#3f3f46",
            lineColor: "#10b981",
            secondaryColor: "#111114",
            tertiaryColor: "#09090b",
            clusterBkg: "#0d0d10",
            clusterBorder: "#27272a",
          },
        });

        const uniqueId = `gitdiagram_${reactId}_${Date.now()}`;
        const { svg } = await mermaid.render(uniqueId, diagram.mermaidCode);
        if (active) {
          setRenderError("");
          setSvgHtml(svg);
        }
      })
      .catch((err) => {
        if (active) {
          setRenderError(
            err instanceof Error ? err.message : "Failed to render Mermaid architecture diagram."
          );
        }
      });

    return () => {
      active = false;
    };
  }, [diagram.mermaidCode, reactId]);

  const handleSvgClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const nodeGroup = target?.closest("g.node") as HTMLElement | null;
    if (!nodeGroup) return;

    const rawId = nodeGroup.id || "";
    const matchedKey = Object.keys(diagram.nodePaths).find(
      (k) => rawId.includes(`-${k}-`) || rawId.endsWith(`-${k}`) || rawId === k
    );

    if (matchedKey) {
      const repoPath = diagram.nodePaths[matchedKey];
      setSelectedNodePath(repoPath);
      if (repoPath && onSelectPath) {
        onSelectPath(repoPath);
      }
    }
  };

  const handleRegenerate = async () => {
    setRegenerating(true);
    try {
      const res = await fetch("/api/github/diagram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ owner, repo, forceRefresh: true }),
      });
      if (res.ok) {
        const data = (await res.json()) as { diagram: GitDiagramResult };
        setDiagram(data.diagram);
      }
    } finally {
      setRegenerating(false);
    }
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(diagram.mermaidCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadSvg = () => {
    if (!svgHtml) return;
    const blob = new Blob([svgHtml], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${owner}-${repo}-gitdiagram.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section
      id="diagram"
      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 space-y-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-emerald-500">
            <Network className="h-3.5 w-3.5" />
            GitDiagram
          </div>
          <h2 className="mt-1 text-xl font-bold tracking-tight">
            Repository Architecture Map
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)] max-w-2xl">
            {diagram.explanation}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Badge variant="violet" className="font-mono">
            {diagram.generatedBy === "ai" ? `AI (${diagram.provider})` : "Live Tree Analyzer"}
          </Badge>
          <Button size="sm" variant="secondary" onClick={() => setZoom((z) => Math.max(0.6, z - 0.15))}>
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setZoom(1)} title="Reset Zoom">
            <Maximize2 className="h-3.5 w-3.5" />
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setZoom((z) => Math.min(2, z + 0.15))}>
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <Button size="sm" variant="outline" onClick={() => setShowCode((p) => !p)}>
            <Code2 className="h-3.5 w-3.5" />
            {showCode ? "Diagram" : "Mermaid"}
          </Button>
          <Button size="sm" variant="outline" onClick={handleCopy}>
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </Button>
          <Button size="sm" variant="outline" onClick={handleDownloadSvg} disabled={!svgHtml}>
            <Download className="h-3.5 w-3.5" />
            SVG
          </Button>
          <Button size="sm" variant="cyan" onClick={handleRegenerate} disabled={regenerating}>
            {regenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Refresh
          </Button>
        </div>
      </div>

      {/* Selected Node Banner */}
      {selectedNodePath !== null && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5 text-xs">
          <span>
            Selected Path:{" "}
            <code className="font-mono text-emerald-500 dark:text-emerald-400">
              {selectedNodePath || "(Repository Root)"}
            </code>
          </span>
          <a
            href={
              selectedNodePath
                ? `https://github.com/${owner}/${repo}/tree/${defaultBranch}/${selectedNodePath}`
                : `https://github.com/${owner}/${repo}`
            }
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[var(--text-primary)] hover:underline"
          >
            Open in GitHub <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      )}

      {/* Diagram Canvas or Mermaid Source */}
      {showCode ? (
        <pre className="max-h-[480px] overflow-auto rounded-xl border border-[var(--border-subtle)] bg-[#090b10] p-4 text-xs font-mono text-slate-200">
          {diagram.mermaidCode}
        </pre>
      ) : (
        <div className="overflow-auto rounded-xl border border-[var(--border-subtle)] bg-[#080a10] p-6 min-h-[340px]">
          {renderError ? (
            <div className="space-y-3 text-xs text-rose-300">
              <p>Mermaid render error: {renderError}</p>
              <pre className="rounded bg-black/40 p-3 font-mono text-slate-300">
                {diagram.mermaidCode}
              </pre>
            </div>
          ) : svgHtml ? (
            <div
              onClick={handleSvgClick}
              style={{ transform: `scale(${zoom})`, transformOrigin: "top center" }}
              className="transition-transform duration-150 [&_svg]:mx-auto [&_svg]:max-w-full [&_g.node]:cursor-pointer"
              dangerouslySetInnerHTML={{ __html: svgHtml }}
            />
          ) : (
            <div className="flex h-64 items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
              Rendering interactive GitDiagram...
            </div>
          )}
        </div>
      )}

      {/* Detected Stack & Architectural Layers */}
      {diagram.layers.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {diagram.layers.map((layer) => (
            <div
              key={layer.name}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3.5 space-y-2"
            >
              <div className="text-xs font-semibold text-[var(--text-primary)]">{layer.name}</div>
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                {layer.role}
              </p>
              <div className="flex flex-wrap gap-1 pt-1">
                {layer.paths.map((p) => (
                  <button
                    key={p}
                    onClick={() => {
                      setSelectedNodePath(p);
                      onSelectPath?.(p);
                    }}
                    className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-emerald-500 dark:text-emerald-400 hover:border-[var(--border-strong)] cursor-pointer"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

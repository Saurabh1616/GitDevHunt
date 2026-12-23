"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Maximize2,
  Moon,
  Network,
  RefreshCw,
  Search,
  Sun,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type {
  GitDiagramEdge,
  GitDiagramGroup,
  GitDiagramNode,
  GitDiagramResult,
} from "@/types/database";

interface GitDiagramViewerProps {
  owner: string;
  repo: string;
  defaultBranch: string;
  initialDiagram: GitDiagramResult;
  onSelectPath?: (path: string) => void;
}

type ViewMode = "canvas" | "mermaid" | "code";

interface LayoutNode extends GitDiagramNode {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface LayoutGroup extends GitDiagramGroup {
  x: number;
  y: number;
  w: number;
  h: number;
}

const TONE_PALETTE_LIGHT: Record<
  GitDiagramGroup["tone"],
  { bg: string; border: string; title: string; cardBorder: string; accent: string }
> = {
  blue: {
    bg: "#eaf1fe",
    border: "#bfd4fa",
    title: "#35518c",
    cardBorder: "#cbdcf9",
    accent: "#3b82f6",
  },
  amber: {
    bg: "#fdf2e6",
    border: "#f4d3b0",
    title: "#8c5627",
    cardBorder: "#f1d8be",
    accent: "#d97706",
  },
  rose: {
    bg: "#fcecf0",
    border: "#f3c5d0",
    title: "#883a4f",
    cardBorder: "#f0ced6",
    accent: "#e11d48",
  },
  emerald: {
    bg: "#e6f5ee",
    border: "#b4e0cb",
    title: "#1e664b",
    cardBorder: "#bce2d0",
    accent: "#10b981",
  },
  violet: {
    bg: "#f2edfe",
    border: "#d4c3f9",
    title: "#583993",
    cardBorder: "#d7c9f7",
    accent: "#8b5cf6",
  },
};

const TONE_PALETTE_DARK: Record<
  GitDiagramGroup["tone"],
  { bg: string; border: string; title: string; cardBorder: string; accent: string }
> = {
  blue: {
    bg: "rgba(30, 58, 138, 0.22)",
    border: "rgba(96, 165, 250, 0.35)",
    title: "#93c5fd",
    cardBorder: "rgba(96, 165, 250, 0.32)",
    accent: "#60a5fa",
  },
  amber: {
    bg: "rgba(120, 53, 15, 0.22)",
    border: "rgba(251, 191, 36, 0.35)",
    title: "#fcd34d",
    cardBorder: "rgba(251, 191, 36, 0.30)",
    accent: "#fbbf24",
  },
  rose: {
    bg: "rgba(136, 19, 55, 0.22)",
    border: "rgba(251, 113, 133, 0.35)",
    title: "#fda4af",
    cardBorder: "rgba(251, 113, 133, 0.30)",
    accent: "#fb7185",
  },
  emerald: {
    bg: "rgba(6, 78, 59, 0.26)",
    border: "rgba(52, 211, 153, 0.38)",
    title: "#6ee7b7",
    cardBorder: "rgba(52, 211, 153, 0.30)",
    accent: "#34d399",
  },
  violet: {
    bg: "rgba(76, 29, 149, 0.22)",
    border: "rgba(167, 139, 250, 0.35)",
    title: "#c4b5fd",
    cardBorder: "rgba(167, 139, 250, 0.30)",
    accent: "#a78bfa",
  },
};

function computeArchitectureLayout(
  nodes: GitDiagramNode[],
  groups: GitDiagramGroup[]
): {
  width: number;
  height: number;
  layoutNodes: LayoutNode[];
  layoutGroups: LayoutGroup[];
  nodeMap: Map<string, LayoutNode>;
} {
  const NODE_W = 168;
  const NODE_H = 56;
  const NODE_GAP_X = 34;
  const NODE_GAP_Y = 44;
  const GROUP_PAD_X = 28;
  const GROUP_PAD_TOP = 44;
  const GROUP_PAD_BOTTOM = 28;
  const ROW_GAP = 88;
  const COL_GAP = 76;
  const OUTER_PAD = 56;

  const nodeById = new Map<string, GitDiagramNode>();
  for (const n of nodes) nodeById.set(n.id, n);

  const actor = nodes.find((n) => n.kind === "actor");

  // Pre-compute each group's internal grid size
  const sizedGroups = groups
    .map((g) => {
      const members = g.nodeIds
        .map((id) => nodeById.get(id))
        .filter((n): n is GitDiagramNode => Boolean(n));
      if (members.length === 0) return null;
      const cols = members.length <= 2 ? members.length : members.length <= 4 ? 2 : Math.min(4, Math.ceil(members.length / 2));
      const rows = Math.ceil(members.length / cols);
      const w = cols * NODE_W + (cols - 1) * NODE_GAP_X + GROUP_PAD_X * 2;
      const h = rows * NODE_H + (rows - 1) * NODE_GAP_Y + GROUP_PAD_TOP + GROUP_PAD_BOTTOM;
      return { group: g, members, cols, rows, w, h };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  // Arrange groups into visual rows (up to 2 side-by-side when compact, full width when wide)
  const rows: (typeof sizedGroups)[] = [];
  let currentRow: typeof sizedGroups = [];
  let currentWidth = 0;
  const MAX_ROW_W = 980;

  for (const sg of sizedGroups) {
    const projected = currentRow.length === 0 ? sg.w : currentWidth + COL_GAP + sg.w;
    if (currentRow.length >= 2 || (currentRow.length > 0 && projected > MAX_ROW_W)) {
      rows.push(currentRow);
      currentRow = [sg];
      currentWidth = sg.w;
    } else {
      currentRow.push(sg);
      currentWidth = projected;
    }
  }
  if (currentRow.length > 0) rows.push(currentRow);

  const rowWidths = rows.map((r) => r.reduce((sum, g) => sum + g.w, 0) + Math.max(0, r.length - 1) * COL_GAP);
  const canvasW = Math.max(760, ...rowWidths) + OUTER_PAD * 2;

  const layoutNodes: LayoutNode[] = [];
  const layoutGroups: LayoutGroup[] = [];
  let cursorY = OUTER_PAD;

  if (actor) {
    const actorSize = 68;
    layoutNodes.push({
      ...actor,
      x: canvasW / 2 - actorSize / 2,
      y: cursorY,
      w: actorSize,
      h: actorSize,
    });
    cursorY += actorSize + 58;
  }

  for (const row of rows) {
    const totalW = row.reduce((sum, g) => sum + g.w, 0) + Math.max(0, row.length - 1) * COL_GAP;
    let cursorX = (canvasW - totalW) / 2;
    let rowMaxH = 0;

    for (const sg of row) {
      layoutGroups.push({
        ...sg.group,
        x: cursorX,
        y: cursorY,
        w: sg.w,
        h: sg.h,
      });

      sg.members.forEach((m, idx) => {
        const col = idx % sg.cols;
        const rIdx = Math.floor(idx / sg.cols);
        const nodesInThisRow =
          rIdx === sg.rows - 1 && sg.members.length % sg.cols !== 0
            ? sg.members.length % sg.cols
            : sg.cols;
        const thisRowW = nodesInThisRow * NODE_W + (nodesInThisRow - 1) * NODE_GAP_X;
        const rowStartX = cursorX + (sg.w - thisRowW) / 2;

        layoutNodes.push({
          ...m,
          x: rowStartX + col * (NODE_W + NODE_GAP_X),
          y: cursorY + GROUP_PAD_TOP + rIdx * (NODE_H + NODE_GAP_Y),
          w: NODE_W,
          h: NODE_H,
        });
      });

      cursorX += sg.w + COL_GAP;
      rowMaxH = Math.max(rowMaxH, sg.h);
    }

    cursorY += rowMaxH + ROW_GAP;
  }

  const canvasH = Math.max(420, cursorY - ROW_GAP + OUTER_PAD);
  const nodeMap = new Map<string, LayoutNode>();
  for (const n of layoutNodes) nodeMap.set(n.id, n);

  return { width: canvasW, height: canvasH, layoutNodes, layoutGroups, nodeMap };
}

function buildOrthogonalPath(
  from: LayoutNode,
  to: LayoutNode,
  edgeIndex: number
): { d: string; lx: number; ly: number } {
  const fcx = from.x + from.w / 2;
  const fcy = from.y + from.h / 2;
  const tcx = to.x + to.w / 2;
  const tcy = to.y + to.h / 2;

  const offset = ((edgeIndex % 5) - 2) * 8;
  const goingDown = tcy > fcy + 20;
  const goingUp = tcy < fcy - 20;

  if (goingDown) {
    const x1 = fcx + offset * 0.5;
    const y1 = from.y + from.h;
    const x2 = tcx + offset * 0.5;
    const y2 = to.y;
    const midY = y1 + (y2 - y1) * 0.5 + offset;
    const r = Math.min(10, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 4);

    if (Math.abs(x2 - x1) < 6) {
      return {
        d: `M ${x1} ${y1} L ${x2} ${y2}`,
        lx: x1,
        ly: (y1 + y2) / 2,
      };
    }

    const dir = x2 > x1 ? 1 : -1;
    const d = [
      `M ${x1} ${y1}`,
      `L ${x1} ${midY - r}`,
      `Q ${x1} ${midY} ${x1 + dir * r} ${midY}`,
      `L ${x2 - dir * r} ${midY}`,
      `Q ${x2} ${midY} ${x2} ${midY + r}`,
      `L ${x2} ${y2}`,
    ].join(" ");
    return { d, lx: (x1 + x2) / 2, ly: midY };
  }

  if (goingUp) {
    const sideRight = tcx >= fcx;
    const x1 = sideRight ? from.x + from.w : from.x;
    const y1 = fcy;
    const x2 = sideRight ? to.x + to.w : to.x;
    const y2 = tcy;
    const railX = (sideRight ? Math.max(x1, x2) + 24 : Math.min(x1, x2) - 24) + offset;
    return {
      d: `M ${x1} ${y1} L ${railX} ${y1} L ${railX} ${y2} L ${x2} ${y2}`,
      lx: railX,
      ly: (y1 + y2) / 2,
    };
  }

  // Same horizontal row
  const goingRight = tcx >= fcx;
  const x1 = goingRight ? from.x + from.w : from.x;
  const y1 = fcy + offset * 0.4;
  const x2 = goingRight ? to.x : to.x + to.w;
  const y2 = tcy + offset * 0.4;
  return {
    d: `M ${x1} ${y1} L ${x2} ${y2}`,
    lx: (x1 + x2) / 2,
    ly: y1 - 10,
  };
}

function resolveLabelCollisions(
  items: { key: string; x: number; y: number; w: number; h: number }[],
  nodes: LayoutNode[]
): Map<string, { x: number; y: number; hiddenWhenIdle: boolean }> {
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  const result = new Map<string, { x: number; y: number; hiddenWhenIdle: boolean }>();

  const overlapsRect = (
    ax: number,
    ay: number,
    aw: number,
    ah: number,
    bx: number,
    by: number,
    bw: number,
    bh: number,
    pad = 4
  ) =>
    Math.abs(ax - bx) < (aw + bw) / 2 + pad &&
    Math.abs(ay - by) < (ah + bh) / 2 + pad;

  for (const item of items) {
    let cx = item.x;
    let cy = item.y;

    const hitsAny = (x: number, y: number) =>
      placed.some((p) => overlapsRect(x, y, item.w, item.h, p.x, p.y, p.w, p.h, 5)) ||
      nodes.some((n) =>
        overlapsRect(x, y, item.w, item.h, n.x + n.w / 2, n.y + n.h / 2, n.w, n.h, 6)
      );

    let foundSpot = !hitsAny(cx, cy);
    if (!foundSpot) {
      const offsets: [number, number][] = [
        [0, -24],
        [0, 24],
        [-48, 0],
        [48, 0],
        [0, -46],
        [0, 46],
        [-72, -24],
        [72, -24],
        [-72, 24],
        [72, 24],
        [0, -68],
        [0, 68],
        [96, 0],
        [-96, 0],
      ];
      for (const [dx, dy] of offsets) {
        if (!hitsAny(cx + dx, cy + dy)) {
          cx += dx;
          cy += dy;
          foundSpot = true;
          break;
        }
      }
    }

    if (foundSpot) {
      placed.push({ x: cx, y: cy, w: item.w, h: item.h });
    }
    result.set(item.key, { x: cx, y: cy, hiddenWhenIdle: !foundSpot });
  }

  return result;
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
  const hasRichGraph = Boolean(diagram.nodes?.length && diagram.groups?.length);
  const [viewMode, setViewMode] = useState<ViewMode>(hasRichGraph ? "canvas" : "mermaid");
  const [canvasTheme, setCanvasTheme] = useState<"light" | "dark">("light");
  const [svgHtml, setSvgHtml] = useState<string>("");
  const [renderError, setRenderError] = useState<string>("");
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);

  const [copied, setCopied] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredEdgeKey, setHoveredEdgeKey] = useState<string | null>(null);
  const [selectedEdgeKey, setSelectedEdgeKey] = useState<string | null>(null);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number; cw: number } | null>(null);
  const [nodeSearch, setNodeSearch] = useState("");

  // Render Mermaid only when Mermaid view is opened
  useEffect(() => {
    if (viewMode !== "mermaid") return;
    let active = true;

    import("mermaid")
      .then(async (mod) => {
        const mermaid = mod.default;
        mermaid.initialize({
          startOnLoad: false,
          theme: canvasTheme === "dark" ? "dark" : "default",
          securityLevel: "loose",
          flowchart: {
            curve: "stepBefore",
            htmlLabels: true,
            padding: 16,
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
  }, [diagram.mermaidCode, reactId, viewMode, canvasTheme]);

  const layout = useMemo(() => {
    if (!diagram.nodes?.length || !diagram.groups?.length) return null;
    return computeArchitectureLayout(diagram.nodes, diagram.groups);
  }, [diagram.nodes, diagram.groups]);

  const activeEdges = useMemo<GitDiagramEdge[]>(() => diagram.edges || [], [diagram.edges]);

  const routedEdges = useMemo(() => {
    if (!layout) return [];
    const base = activeEdges
      .map((edge, idx) => {
        const from = layout.nodeMap.get(edge.from);
        const to = layout.nodeMap.get(edge.to);
        if (!from || !to) return null;
        const { d, lx, ly } = buildOrthogonalPath(from, to, idx);
        const pillW = Math.max(66, (edge.label || "").length * 6.2 + 14);
        return {
          key: `${edge.from}-${edge.to}-${idx}`,
          edge,
          d,
          lx,
          ly,
          pillW,
          pillH: 17,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const labelPos = resolveLabelCollisions(
      base
        .filter((b) => Boolean(b.edge.label))
        .map((b) => ({ key: b.key, x: b.lx, y: b.ly, w: b.pillW, h: b.pillH })),
      layout.layoutNodes
    );

    return base.map((b) => {
      const resolved = labelPos.get(b.key);
      return {
        ...b,
        lx: resolved?.x ?? b.lx,
        ly: resolved?.y ?? b.ly,
        hiddenWhenIdle: resolved?.hiddenWhenIdle ?? false,
      };
    });
  }, [layout, activeEdges]);

  const nodeById = useMemo(() => {
    const map = new Map<string, GitDiagramNode>();
    for (const n of diagram.nodes || []) map.set(n.id, n);
    return map;
  }, [diagram.nodes]);

  const activeEdgeKey = hoveredEdgeKey ?? selectedEdgeKey;

  const activeEdgeInfo = useMemo(() => {
    if (!activeEdgeKey) return null;
    const found = routedEdges.find((r) => r.key === activeEdgeKey);
    if (!found) return null;
    const fromNode = nodeById.get(found.edge.from);
    const toNode = nodeById.get(found.edge.to);
    if (!fromNode || !toNode) return null;
    return { ...found, fromNode, toNode };
  }, [activeEdgeKey, routedEdges, nodeById]);

  const hoveredNodeStats = useMemo(() => {
    if (!hoveredNodeId) return null;
    const node = nodeById.get(hoveredNodeId);
    if (!node) return null;
    const incoming = activeEdges.filter((e) => e.to === hoveredNodeId).length;
    const outgoing = activeEdges.filter((e) => e.from === hoveredNodeId).length;
    return { node, incoming, outgoing };
  }, [hoveredNodeId, nodeById, activeEdges]);

  const connectedSet = useMemo(() => {
    if (activeEdgeInfo) {
      return new Set<string>([activeEdgeInfo.edge.from, activeEdgeInfo.edge.to]);
    }
    if (!hoveredNodeId) return null;
    const set = new Set<string>([hoveredNodeId]);
    for (const e of activeEdges) {
      if (e.from === hoveredNodeId) set.add(e.to);
      if (e.to === hoveredNodeId) set.add(e.from);
    }
    return set;
  }, [hoveredNodeId, activeEdgeInfo, activeEdges]);

  const matchedSearchIds = useMemo(() => {
    const q = nodeSearch.trim().toLowerCase();
    if (!q || !diagram.nodes) return null;
    const set = new Set<string>();
    for (const n of diagram.nodes) {
      if (
        n.title.toLowerCase().includes(q) ||
        n.fileName.toLowerCase().includes(q) ||
        n.path.toLowerCase().includes(q)
      ) {
        set.add(n.id);
      }
    }
    return set;
  }, [nodeSearch, diagram.nodes]);

  const selectedNodePath =
    selectedNodeId !== null ? diagram.nodePaths[selectedNodeId] ?? null : null;

  const palette = canvasTheme === "light" ? TONE_PALETTE_LIGHT : TONE_PALETTE_DARK;

  const handleMermaidSvgClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const nodeGroup = target?.closest("g.node") as HTMLElement | null;
    if (!nodeGroup) return;

    const rawId = nodeGroup.id || "";
    const matchedKey = Object.keys(diagram.nodePaths).find(
      (k) => rawId.includes(`-${k}-`) || rawId.endsWith(`-${k}`) || rawId === k
    );
    if (matchedKey) {
      setSelectedNodeId(matchedKey);
      const repoPath = diagram.nodePaths[matchedKey];
      if (repoPath && onSelectPath) onSelectPath(repoPath);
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
        setViewMode(data.diagram.nodes?.length && data.diagram.groups?.length ? "canvas" : "mermaid");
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
    let rawSvg = "";
    if (viewMode === "canvas" && svgRef.current) {
      rawSvg = new XMLSerializer().serializeToString(svgRef.current);
      if (!rawSvg.includes("xmlns=")) {
        rawSvg = rawSvg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
      }
    } else if (svgHtml) {
      rawSvg = svgHtml;
    }
    if (!rawSvg) return;
    const blob = new Blob([rawSvg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${owner}-${repo}-gitdiagram.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      (e.target as HTMLElement).closest("[data-node-id]") ||
      (e.target as HTMLElement).closest("[data-edge-key]")
    ) {
      return;
    }
    setSelectedEdgeKey(null);
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      setPointerPos({ x: e.clientX - rect.left, y: e.clientY - rect.top, cw: rect.width });
    }
    if (!dragging || !dragStartRef.current) return;
    setPan({
      x: dragStartRef.current.px + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.py + (e.clientY - dragStartRef.current.y),
    });
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    setDragging(false);
    dragStartRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const onCanvasLeave = () => {
    setHoveredEdgeKey(null);
    setHoveredNodeId(null);
    setPointerPos(null);
  };

  const mappedFileCount = diagram.nodes
    ? diagram.nodes.filter((n) => n.kind !== "actor").length
    : 0;

  const badgeLabel =
    diagram.generatedBy === "ai"
      ? `AI · ${diagram.provider}`
      : diagram.generatedBy === "code-analyzer"
      ? `Live Code Graph · ${mappedFileCount} modules · ${diagram.importEdgesCount || 0} edges`
      : "Tree Fallback";

  return (
    <section
      id="diagram"
      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-emerald-500">
              <Network className="h-3.5 w-3.5" />
              GitDiagram
            </span>
            <Badge variant="cyan" className="font-mono text-[10px]">
              {badgeLabel}
            </Badge>
          </div>
          <h2 className="text-xl font-bold tracking-tight">Repository Architecture Map</h2>
          <p className="text-xs text-[var(--text-secondary)] max-w-3xl leading-relaxed">
            {diagram.explanation}
          </p>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {hasRichGraph && (
            <Button
              size="sm"
              variant={viewMode === "canvas" ? "default" : "outline"}
              onClick={() => setViewMode("canvas")}
            >
              Map
            </Button>
          )}
          <Button
            size="sm"
            variant={viewMode === "mermaid" ? "default" : "outline"}
            onClick={() => setViewMode("mermaid")}
          >
            Mermaid
          </Button>
          <Button
            size="sm"
            variant={viewMode === "code" ? "default" : "outline"}
            onClick={() => setViewMode("code")}
          >
            <Code2 className="h-3.5 w-3.5" />
            Code
          </Button>

          <Button
            size="sm"
            variant="secondary"
            onClick={() => setCanvasTheme((t) => (t === "light" ? "dark" : "light"))}
            title="Toggle diagram theme"
          >
            {canvasTheme === "light" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setZoom((z) => Math.max(0.45, z - 0.15))}>
            <ZoomOut className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            title="Reset Zoom & Pan"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setZoom((z) => Math.min(2.2, z + 0.15))}>
            <ZoomIn className="h-3.5 w-3.5" />
          </Button>
          <Button size="sm" variant="outline" onClick={handleCopy}>
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy"}
          </Button>
          <Button size="sm" variant="outline" onClick={handleDownloadSvg}>
            <Download className="h-3.5 w-3.5" />
            SVG
          </Button>
          <Button size="sm" variant="cyan" onClick={handleRegenerate} disabled={regenerating}>
            {regenerating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Refresh
          </Button>
        </div>
      </div>

      {/* Quick Search + Selected Node Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        {hasRichGraph && viewMode === "canvas" ? (
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-secondary)]" />
            <input
              type="text"
              value={nodeSearch}
              onChange={(e) => setNodeSearch(e.target.value)}
              placeholder="Highlight file or module..."
              className="h-8 w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-8 pr-3 text-xs font-mono outline-none focus:border-emerald-500/60"
            />
          </div>
        ) : (
          <div />
        )}

        {activeEdgeInfo ? (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs">
            <span className="font-mono text-[10px] uppercase tracking-wider text-sky-500 dark:text-sky-400 font-semibold">
              FROM
            </span>
            <button
              onClick={() => {
                setSelectedNodeId(activeEdgeInfo.fromNode.id);
                if (activeEdgeInfo.fromNode.path) onSelectPath?.(activeEdgeInfo.fromNode.path);
              }}
              className="font-mono font-semibold text-[var(--text-primary)] hover:text-emerald-500 hover:underline cursor-pointer"
              title={activeEdgeInfo.fromNode.path || activeEdgeInfo.fromNode.title}
            >
              {activeEdgeInfo.fromNode.title}
              {activeEdgeInfo.fromNode.fileName ? ` (${activeEdgeInfo.fromNode.fileName})` : ""}
            </button>
            <span className="rounded bg-[var(--bg-surface)] border border-emerald-500/30 px-1.5 py-0.5 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
              ── {activeEdgeInfo.edge.label || "connects"} ──▶
            </span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-semibold">
              TO
            </span>
            <button
              onClick={() => {
                setSelectedNodeId(activeEdgeInfo.toNode.id);
                if (activeEdgeInfo.toNode.path) onSelectPath?.(activeEdgeInfo.toNode.path);
              }}
              className="font-mono font-semibold text-[var(--text-primary)] hover:text-emerald-500 hover:underline cursor-pointer"
              title={activeEdgeInfo.toNode.path || activeEdgeInfo.toNode.title}
            >
              {activeEdgeInfo.toNode.title}
              {activeEdgeInfo.toNode.fileName ? ` (${activeEdgeInfo.toNode.fileName})` : ""}
            </button>
            {selectedEdgeKey && !hoveredEdgeKey && (
              <button
                onClick={() => setSelectedEdgeKey(null)}
                className="ml-1 font-mono text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                title="Clear pinned pipeline"
              >
                ×
              </button>
            )}
          </div>
        ) : hoveredNodeStats ? (
          <div className="flex flex-wrap items-center gap-2.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-mono">
            <span className="font-semibold text-[var(--text-primary)]">
              {hoveredNodeStats.node.title}
            </span>
            <span className="text-sky-500 dark:text-sky-400">
              ← {hoveredNodeStats.incoming} incoming
            </span>
            <span className="text-emerald-600 dark:text-emerald-400">
              → {hoveredNodeStats.outgoing} outgoing
            </span>
          </div>
        ) : selectedNodePath !== null ? (
          <div className="flex flex-wrap items-center gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs">
            <span>
              Selected:{" "}
              <code className="font-mono text-emerald-600 dark:text-emerald-400">
                {selectedNodePath || "(Repository Entry)"}
              </code>
            </span>
            {selectedNodePath && onSelectPath && (
              <button
                onClick={() => onSelectPath(selectedNodePath)}
                className="font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Open File ↓
              </button>
            )}
            <a
              href={
                selectedNodePath
                  ? `https://github.com/${owner}/${repo}/blob/${defaultBranch}/${selectedNodePath}`
                  : `https://github.com/${owner}/${repo}`
              }
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[var(--text-primary)] hover:underline"
            >
              GitHub <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        ) : (
          <p className="text-[11px] font-mono text-[var(--text-secondary)]">
            Hover any pipeline to see source → target · Hover node to trace flow · Click to pin or open file
          </p>
        )}
      </div>

      {/* Main Viewer Canvas */}
      {viewMode === "code" ? (
        <pre className="max-h-[540px] overflow-auto rounded-xl border border-[var(--border-subtle)] bg-[#090b10] p-4 text-xs font-mono text-slate-200 leading-relaxed">
          {diagram.mermaidCode}
        </pre>
      ) : viewMode === "canvas" && layout ? (
        <div
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={onCanvasLeave}
          className={`relative overflow-hidden rounded-xl border border-[var(--border-subtle)] min-h-[460px] select-none ${
            dragging ? "cursor-grabbing" : "cursor-grab"
          }`}
          style={{
            background:
              canvasTheme === "light"
                ? "radial-gradient(circle at 20% 10%, #f5effd 0%, #f2ecf9 50%, #eef0fb 100%)"
                : "radial-gradient(circle at 20% 10%, #11131b 0%, #0b0d13 60%, #090a0f 100%)",
          }}
        >
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: "top center",
              transition: dragging ? "none" : "transform 140ms ease-out",
            }}
            className="flex justify-center p-4"
          >
            <svg
              ref={svgRef}
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              width={layout.width}
              height={layout.height}
              className="max-w-full h-auto"
              role="img"
              aria-label={`Architecture diagram for ${owner}/${repo}`}
            >
              <defs>
                <filter id={`shadow-${reactId}`} x="-12%" y="-12%" width="124%" height="132%">
                  <feDropShadow
                    dx="0"
                    dy="3"
                    stdDeviation="4"
                    floodColor={canvasTheme === "light" ? "#1e1b4b" : "#000000"}
                    floodOpacity={canvasTheme === "light" ? "0.10" : "0.45"}
                  />
                </filter>
                <marker
                  id={`arrow-${reactId}`}
                  viewBox="0 0 10 10"
                  refX="8.5"
                  refY="5"
                  markerWidth="6.5"
                  markerHeight="6.5"
                  orient="auto-start-reverse"
                >
                  <path
                    d="M 0 1.2 L 9 5 L 0 8.8 z"
                    fill={canvasTheme === "light" ? "#7e7894" : "#94a3b8"}
                  />
                </marker>
                <marker
                  id={`arrow-hi-${reactId}`}
                  viewBox="0 0 10 10"
                  refX="8.5"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#10b981" />
                </marker>
                <marker
                  id={`arrow-in-${reactId}`}
                  viewBox="0 0 10 10"
                  refX="8.5"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#0ea5e9" />
                </marker>
                <filter id={`glow-${reactId}`} x="-25%" y="-25%" width="150%" height="150%">
                  <feGaussianBlur stdDeviation="2.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {/* Soft Tinted Domain Groups */}
              {layout.layoutGroups.map((g) => {
                const pal = palette[g.tone];
                return (
                  <g key={g.id}>
                    <rect
                      x={g.x}
                      y={g.y}
                      width={g.w}
                      height={g.h}
                      rx={14}
                      ry={14}
                      fill={pal.bg}
                      stroke={pal.border}
                      strokeWidth={1.35}
                    />
                    <text
                      x={g.x + 16}
                      y={g.y + 23}
                      fill={pal.title}
                      fontSize={10.5}
                      fontWeight={700}
                      letterSpacing="0.08em"
                      style={{ fontFamily: "var(--font-mono), ui-monospace, monospace" }}
                    >
                      {g.label}
                    </text>
                  </g>
                );
              })}

              {/* Layer 2: Orthogonal Dependency Edge Paths + wide interactive hit targets */}
              {routedEdges.map(({ key, edge, d }) => {
                const isDirectEdge = activeEdgeKey === key;
                const isOutgoingFromNode = !activeEdgeKey && hoveredNodeId === edge.from;
                const isIncomingToNode = !activeEdgeKey && hoveredNodeId === edge.to;
                const isHighlighted = isDirectEdge || isOutgoingFromNode || isIncomingToNode;
                const hasFocus = activeEdgeKey !== null || hoveredNodeId !== null;
                const isDimmed = hasFocus && !isHighlighted;
                const strokeColor = isDirectEdge
                  ? "#10b981"
                  : isIncomingToNode
                  ? "#0ea5e9"
                  : isOutgoingFromNode
                  ? "#10b981"
                  : canvasTheme === "light"
                  ? "#8b85a1"
                  : "#64748b";

                return (
                  <g key={`path-${key}`} data-edge-key={key}>
                    <path
                      d={d}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isDirectEdge ? 3 : isHighlighted ? 2.2 : 1.35}
                      strokeDasharray={isHighlighted ? "7 5" : edge.dashed ? "5 4" : undefined}
                      className={isHighlighted ? "pipeline-flow-active" : undefined}
                      filter={isDirectEdge ? `url(#glow-${reactId})` : undefined}
                      markerEnd={
                        isIncomingToNode
                          ? `url(#arrow-in-${reactId})`
                          : isHighlighted
                          ? `url(#arrow-hi-${reactId})`
                          : `url(#arrow-${reactId})`
                      }
                      style={{
                        opacity: isDimmed ? 0.14 : isHighlighted ? 1 : 0.85,
                        transition: "opacity 160ms ease, stroke-width 140ms ease",
                        pointerEvents: "none",
                      }}
                    />
                    {/* Wide invisible hit path so hovering/dragging along any pipeline is effortless */}
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={18}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      style={{ cursor: "pointer", pointerEvents: "stroke" }}
                      onPointerEnter={() => setHoveredEdgeKey(key)}
                      onPointerLeave={() =>
                        setHoveredEdgeKey((cur) => (cur === key ? null : cur))
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedEdgeKey((cur) => (cur === key ? null : key));
                      }}
                    />
                  </g>
                );
              })}

              {/* Layer 3: Nodes */}
              {layout.layoutNodes.map((n) => {
                const isEdgeSource = activeEdgeInfo?.edge.from === n.id;
                const isEdgeTarget = activeEdgeInfo?.edge.to === n.id;
                const isSelected = selectedNodeId === n.id;
                const isHovered = hoveredNodeId === n.id;
                const isDimmedByHover = connectedSet !== null && !connectedSet.has(n.id);
                const isDimmedBySearch = matchedSearchIds !== null && !matchedSearchIds.has(n.id);
                const dimmed = isDimmedByHover || isDimmedBySearch;
                const endpointStroke = isEdgeSource
                  ? "#0ea5e9"
                  : isEdgeTarget
                  ? "#10b981"
                  : isSelected || isHovered
                  ? "#10b981"
                  : null;

                if (n.kind === "actor") {
                  const cx = n.x + n.w / 2;
                  const cy = n.y + n.h / 2;
                  return (
                    <g
                      key={n.id}
                      data-node-id={n.id}
                      onMouseEnter={() => setHoveredNodeId(n.id)}
                      onMouseLeave={() => setHoveredNodeId(null)}
                      onClick={() => setSelectedNodeId(n.id)}
                      style={{
                        cursor: "pointer",
                        opacity: dimmed ? 0.25 : 1,
                        transition: "opacity 160ms ease",
                      }}
                    >
                      <circle
                        cx={cx}
                        cy={cy}
                        r={n.w / 2}
                        fill={canvasTheme === "light" ? "#e5e9fc" : "#1e1b4b"}
                        stroke={isHovered || isSelected ? "#10b981" : canvasTheme === "light" ? "#9aa7e6" : "#818cf8"}
                        strokeWidth={isHovered || isSelected ? 2.4 : 1.75}
                        filter={`url(#shadow-${reactId})`}
                      />
                      <text
                        x={cx}
                        y={cy}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={12}
                        fontWeight={600}
                        fill={canvasTheme === "light" ? "#1e2959" : "#e0e7ff"}
                        style={{ fontFamily: "var(--font-sans), system-ui, sans-serif" }}
                      >
                        {n.title}
                      </text>
                    </g>
                  );
                }

                const grpTone =
                  diagram.groups?.find((g) => g.id === n.group)?.tone || "blue";
                const pal = palette[grpTone];

                return (
                  <g
                    key={n.id}
                    data-node-id={n.id}
                    onMouseEnter={() => setHoveredNodeId(n.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    onClick={() => {
                      setSelectedNodeId(n.id);
                      if (n.path && onSelectPath) onSelectPath(n.path);
                    }}
                    style={{
                      cursor: "pointer",
                      opacity: dimmed ? 0.22 : 1,
                      transition: "opacity 160ms ease",
                    }}
                  >
                    <rect
                      x={n.x}
                      y={n.y}
                      width={n.w}
                      height={n.h}
                      rx={10}
                      ry={10}
                      fill={canvasTheme === "light" ? "#ffffff" : "#14161f"}
                      stroke={endpointStroke || pal.cardBorder}
                      strokeWidth={endpointStroke ? 2.4 : 1.25}
                      filter={`url(#shadow-${reactId})`}
                    />
                    <rect
                      x={n.x}
                      y={n.y + 10}
                      width={3}
                      height={n.h - 20}
                      rx={1.5}
                      fill={endpointStroke || pal.accent}
                      opacity={endpointStroke ? 1 : 0.75}
                    />
                    {(isEdgeSource || isEdgeTarget) && (
                      <g transform={`translate(${n.x + n.w - 42}, ${n.y - 10})`}>
                        <rect
                          x={0}
                          y={0}
                          width={38}
                          height={15}
                          rx={7.5}
                          fill={isEdgeSource ? "#0ea5e9" : "#10b981"}
                        />
                        <text
                          x={19}
                          y={7.5}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={8.5}
                          fontWeight={700}
                          fill="#ffffff"
                          style={{ fontFamily: "var(--font-mono), ui-monospace, monospace" }}
                        >
                          {isEdgeSource ? "FROM" : "TO"}
                        </text>
                      </g>
                    )}
                    <text
                      x={n.x + 14}
                      y={n.y + 23}
                      fontSize={12}
                      fontWeight={650}
                      fill={canvasTheme === "light" ? "#18181b" : "#f4f4f5"}
                      style={{ fontFamily: "var(--font-sans), system-ui, sans-serif" }}
                    >
                      {n.title.length > 20 ? n.title.slice(0, 19) + "…" : n.title}
                    </text>
                    <text
                      x={n.x + 14}
                      y={n.y + 41}
                      fontSize={10.2}
                      fill={canvasTheme === "light" ? "#52525b" : "#a1a1aa"}
                      style={{ fontFamily: "var(--font-mono), ui-monospace, monospace" }}
                    >
                      {n.fileName.length > 21 ? n.fileName.slice(0, 20) + "…" : n.fileName}
                    </text>
                  </g>
                );
              })}

              {/* Layer 4: Edge Label Pills (drawn on top with collision avoidance + hoverable) */}
              {routedEdges.map(({ key, edge, lx, ly, pillW, pillH, hiddenWhenIdle }) => {
                if (!edge.label) return null;
                const isDirectEdge = activeEdgeKey === key;
                const isNodeHighlight =
                  !activeEdgeKey && (hoveredNodeId === edge.from || hoveredNodeId === edge.to);
                const isHighlighted = isDirectEdge || isNodeHighlight;
                const isIncoming = !activeEdgeKey && hoveredNodeId === edge.to;
                const hasFocus = activeEdgeKey !== null || hoveredNodeId !== null;
                const isDimmed = hasFocus && !isHighlighted;
                if (isDimmed) return null;
                if (hiddenWhenIdle && !isHighlighted) return null;

                return (
                  <g
                    key={`label-${key}`}
                    data-edge-key={key}
                    transform={`translate(${lx}, ${ly})`}
                    style={{ cursor: "pointer" }}
                    onPointerEnter={() => setHoveredEdgeKey(key)}
                    onPointerLeave={() =>
                      setHoveredEdgeKey((cur) => (cur === key ? null : cur))
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedEdgeKey((cur) => (cur === key ? null : key));
                    }}
                  >
                    <rect
                      x={-pillW / 2}
                      y={-pillH / 2}
                      width={pillW}
                      height={pillH}
                      rx={pillH / 2}
                      fill={
                        canvasTheme === "light"
                          ? isIncoming
                            ? "#e0f2fe"
                            : isHighlighted
                            ? "#ecfdf5"
                            : "rgba(255,255,255,0.96)"
                          : isIncoming
                          ? "#0c4a6e"
                          : isHighlighted
                          ? "#064e3b"
                          : "rgba(15,23,42,0.95)"
                      }
                      stroke={
                        isIncoming
                          ? "#0ea5e9"
                          : isHighlighted
                          ? "#10b981"
                          : canvasTheme === "light"
                          ? "rgba(139,133,161,0.34)"
                          : "rgba(148,163,184,0.30)"
                      }
                      strokeWidth={isHighlighted ? 1.4 : 0.85}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={9.4}
                      fontWeight={isHighlighted ? 650 : 500}
                      fill={
                        isIncoming
                          ? canvasTheme === "light"
                            ? "#075985"
                            : "#7dd3fc"
                          : isHighlighted
                          ? canvasTheme === "light"
                            ? "#065f46"
                            : "#6ee7b7"
                          : canvasTheme === "light"
                          ? "#4b4661"
                          : "#cbd5e1"
                      }
                      style={{ fontFamily: "var(--font-mono), ui-monospace, monospace" }}
                    >
                      {edge.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Floating Pipeline Tooltip */}
          {hoveredEdgeKey && activeEdgeInfo && pointerPos && (
            <div
              className="pointer-events-none absolute z-20 max-w-xs rounded-lg border border-emerald-500/40 bg-[#0d111a]/95 px-3 py-2 text-[11px] text-zinc-100 shadow-xl backdrop-blur-sm space-y-1"
              style={{
                left: Math.max(8, Math.min(pointerPos.x + 14, pointerPos.cw - 270)),
                top: Math.max(8, pointerPos.y - 72),
              }}
            >
              <div className="flex items-center gap-1.5 font-mono">
                <span className="rounded bg-sky-500/20 px-1 py-0.5 text-[9px] font-bold text-sky-300">
                  FROM
                </span>
                <span className="font-semibold text-white truncate">
                  {activeEdgeInfo.fromNode.title}
                </span>
              </div>
              {activeEdgeInfo.fromNode.path && (
                <div className="truncate font-mono text-[10px] text-zinc-400">
                  {activeEdgeInfo.fromNode.path}
                </div>
              )}
              <div className="font-mono text-[10px] text-emerald-400 py-0.5">
                ↓ {activeEdgeInfo.edge.label || "connects to"}
              </div>
              <div className="flex items-center gap-1.5 font-mono">
                <span className="rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] font-bold text-emerald-300">
                  TO
                </span>
                <span className="font-semibold text-white truncate">
                  {activeEdgeInfo.toNode.title}
                </span>
              </div>
              {activeEdgeInfo.toNode.path && (
                <div className="truncate font-mono text-[10px] text-zinc-400">
                  {activeEdgeInfo.toNode.path}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div
          className={`overflow-auto rounded-xl border border-[var(--border-subtle)] p-6 min-h-[380px] ${
            canvasTheme === "light" ? "bg-[#f8f6fc]" : "bg-[#080a10]"
          }`}
        >
          {renderError ? (
            <div className="space-y-3 text-xs text-rose-400">
              <p>Mermaid render error: {renderError}</p>
              <pre className="rounded bg-black/40 p-3 font-mono text-slate-300">
                {diagram.mermaidCode}
              </pre>
            </div>
          ) : svgHtml ? (
            <div
              onClick={handleMermaidSvgClick}
              style={{ transform: `scale(${zoom})`, transformOrigin: "top center" }}
              className="transition-transform duration-150 [&_svg]:mx-auto [&_svg]:max-w-full [&_g.node]:cursor-pointer"
              dangerouslySetInnerHTML={{ __html: svgHtml }}
            />
          ) : (
            <div className="flex h-64 items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
              Rendering Mermaid diagram...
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
                {layer.paths.slice(0, 6).map((p) => (
                  <button
                    key={p}
                    onClick={() => {
                      const matchId = Object.keys(diagram.nodePaths).find(
                        (k) => diagram.nodePaths[k] === p
                      );
                      if (matchId) setSelectedNodeId(matchId);
                      onSelectPath?.(p);
                    }}
                    className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-emerald-600 dark:text-emerald-400 hover:border-[var(--border-strong)] cursor-pointer"
                  >
                    {p.split("/").slice(-2).join("/")}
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

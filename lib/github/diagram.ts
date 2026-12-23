import { callAIJson } from "@/lib/ai/provider";
import { buildDeterministicDiagram, detectStackFromTree } from "@/lib/github/diagram-core";
import { buildMermaidFromGraph, buildRichCodeDiagram } from "@/lib/github/diagram-analyzer";
import type {
  GitDiagramEdge,
  GitDiagramGroup,
  GitDiagramNode,
  GitDiagramResult,
  GitHubRepoFullDetail,
} from "@/types/database";

const diagramCache = new Map<string, { data: GitDiagramResult; expiresAt: number }>();
const DIAGRAM_TTL_MS = 15 * 60 * 1000;

export async function generateGitDiagram(
  detail: GitHubRepoFullDetail,
  forceRefresh = false
): Promise<GitDiagramResult> {
  const key = detail.repo.full_name.toLowerCase();
  const hit = diagramCache.get(key);
  if (!forceRefresh && hit && hit.expiresAt > Date.now()) {
    return hit.data;
  }

  const detectedStack = detectStackFromTree(detail);

  // Step 1: Run real static import & route analyzer on live source files (0 REST quota used)
  const rich = await buildRichCodeDiagram(detail).catch(() => null);

  // Step 2: If an AI key is configured, enrich the graph into GitDiagram-grade semantic architecture
  const condensedTree = detail.tree
    .filter((n) => !/(node_modules|\.next|public\/|assets\/)/.test(n.path))
    .slice(0, 120)
    .map((n) => `${n.type === "tree" ? "[DIR]" : "[FILE]"} ${n.path}`)
    .join("\n");

  const importSummary = rich
    ? rich.context.edges
        .slice(0, 26)
        .map((e) => {
          const fromN = rich.context.nodes.find((n) => n.id === e.from);
          const toN = rich.context.nodes.find((n) => n.id === e.to);
          return `${fromN?.path || e.from} --(${e.label})--> ${toN?.path || e.to}`;
        })
        .join("\n")
    : "No static imports parsed.";

  const rolesSummary = rich ? rich.context.fileRolesSummary.join("\n") : "";

  const systemPrompt =
    "You are GitDiagram, a world-class software architecture visualizer. Given a real repository's file tree, parsed imports, exports, and README, produce a crisp domain-grouped system architecture graph with an entry actor node (Visitor/Developer/Client), 3-5 meaningful UPPERCASE domain subgraphs, human-readable node titles paired with exact filenames, and concise verb-labeled directed edges showing real data/control flow. Return strictly valid JSON.";

  const userPrompt = `Analyze ${detail.repo.full_name} and output strictly valid JSON with exact keys:
- explanation (string: 2-3 crisp sentences explaining how the system works end-to-end)
- nodes (array of 10-18 objects: { id: "ACTOR"|"N1"|"N2"..., title: short 2-3 word human label like "Home page" or "Rewards engine", fileName: exact basename like "page.tsx" or "" for actor, path: exact relative repo path or "" for actor, kind: "actor"|"page"|"api"|"component"|"service"|"data"|"infra", group: group id or "" for actor })
- groups (array of 3-5 objects: { id: short slug, label: "UPPERCASE DOMAIN NAME" e.g. "DISCOVERY", "CARD INTELLIGENCE", "API & STORAGE", "REWARDS AND RANKINGS", tone: "blue"|"amber"|"rose"|"emerald"|"violet", nodeIds: string[] })
- edges (array of { from: nodeId, to: nodeId, label: crisp 2-3 word verb phrase like "browses cards", "loads catalog", "calculates rewards", "stores reports", dashed: boolean })
- layers (array of { name: string, paths: string[], role: string })

Rules:
- Include 1 actor node (id: "ACTOR", kind: "actor") pointing to primary entry point(s).
- Use ONLY real file paths from the repository tree below.
- Never include static asset folders like public/, images/, or node_modules/.
- Every edge must reference valid node IDs from your nodes array.

Repository: ${detail.repo.full_name}
Description: ${detail.repo.description || "N/A"}
Stack: ${detectedStack.join(", ")}

Parsed File Roles:
${rolesSummary}

Parsed Real Import/API Edges:
${importSummary}

File Tree:
${condensedTree}

README Excerpt:
${(detail.readme || "").slice(0, 1800)}`;

  const aiRes = await callAIJson<{
    explanation?: string;
    nodes?: GitDiagramNode[];
    groups?: GitDiagramGroup[];
    edges?: GitDiagramEdge[];
    layers?: { name: string; paths: string[]; role: string }[];
  }>(systemPrompt, userPrompt);

  if (
    aiRes &&
    Array.isArray(aiRes.data.nodes) &&
    aiRes.data.nodes.length >= 4 &&
    Array.isArray(aiRes.data.groups) &&
    aiRes.data.groups.length >= 2 &&
    Array.isArray(aiRes.data.edges)
  ) {
    const validNodeIds = new Set(aiRes.data.nodes.map((n) => n.id));
    const cleanEdges = aiRes.data.edges.filter((e) => validNodeIds.has(e.from) && validNodeIds.has(e.to));
    const cleanGroups = aiRes.data.groups
      .map((g) => ({
        ...g,
        nodeIds: (g.nodeIds || []).filter((id) => validNodeIds.has(id)),
      }))
      .filter((g) => g.nodeIds.length > 0);

    if (cleanGroups.length >= 2 && cleanEdges.length >= 2) {
      const nodePaths: Record<string, string> = {};
      for (const n of aiRes.data.nodes) nodePaths[n.id] = n.path || "";

      const mermaidCode = buildMermaidFromGraph(aiRes.data.nodes, cleanEdges, cleanGroups);
      const result: GitDiagramResult = {
        mermaidCode,
        explanation:
          aiRes.data.explanation ||
          `AI architecture map generated from ${detail.repo.full_name}'s live source files and import graph.`,
        layers: Array.isArray(aiRes.data.layers) ? aiRes.data.layers : rich?.diagram.layers || [],
        nodePaths,
        detectedStack,
        generatedBy: "ai",
        provider: aiRes.provider,
        generatedAt: new Date().toISOString(),
        analyzedFilesCount: rich?.context.analyzedFilesCount,
        importEdgesCount: cleanEdges.length,
        nodes: aiRes.data.nodes,
        edges: cleanEdges,
        groups: cleanGroups,
      };
      diagramCache.set(key, { data: result, expiresAt: Date.now() + DIAGRAM_TTL_MS });
      return result;
    }
  }

  // Step 3: Use rich static code-analyzed diagram (real files, imports, labels, domain groups)
  if (rich) {
    diagramCache.set(key, { data: rich.diagram, expiresAt: Date.now() + DIAGRAM_TTL_MS });
    return rich.diagram;
  }

  // Step 4: Last-resort directory skeleton fallback
  const deterministic = buildDeterministicDiagram(detail);
  diagramCache.set(key, { data: deterministic, expiresAt: Date.now() + DIAGRAM_TTL_MS });
  return deterministic;
}

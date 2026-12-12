import { callAIJson } from "@/lib/ai/provider";
import type { GitDiagramResult, GitHubRepoFullDetail } from "@/types/database";

const diagramCache = new Map<string, { data: GitDiagramResult; expiresAt: number }>();
const DIAGRAM_TTL_MS = 15 * 60 * 1000;

function sanitizeNodeLabel(text: string): string {
  return text.replace(/["`<>[\]{}()]/g, "").trim().slice(0, 42);
}

function detectStackFromTree(detail: GitHubRepoFullDetail): string[] {
  const pathsLower = detail.tree.map((n) => n.path.toLowerCase());
  const has = (name: string) => pathsLower.some((p) => p === name || p.endsWith(`/${name}`));
  const hasPrefix = (prefix: string) => pathsLower.some((p) => p.startsWith(prefix));

  const stack = new Set<string>(Object.keys(detail.languages).slice(0, 4));

  if (pathsLower.some((p) => p.includes("next.config"))) stack.add("Next.js");
  if (pathsLower.some((p) => p.includes("vite.config"))) stack.add("Vite");
  if (has("package.json")) stack.add("Node.js / npm");
  if (has("tsconfig.json")) stack.add("TypeScript");
  if (has("tailwind.config.js") || has("tailwind.config.ts")) stack.add("Tailwind CSS");
  if (has("pyproject.toml") || has("requirements.txt")) stack.add("Python");
  if (has("cargo.toml")) stack.add("Rust (Cargo)");
  if (has("go.mod")) stack.add("Go Modules");
  if (has("dockerfile") || has("docker-compose.yml") || has("compose.yaml")) stack.add("Docker");
  if (hasPrefix(".github/workflows")) stack.add("GitHub Actions");
  if (hasPrefix("prisma/") || has("schema.prisma")) stack.add("Prisma");
  if (hasPrefix("supabase/")) stack.add("Supabase");

  return Array.from(stack).slice(0, 8);
}

function buildDeterministicDiagram(detail: GitHubRepoFullDetail): GitDiagramResult {
  const topDirs = Array.from(
    new Set(
      detail.tree
        .filter((n) => n.type === "tree" && !n.path.includes("/") && !n.path.startsWith("."))
        .map((n) => n.path)
    )
  );

  // Also inspect nested src/* directories if src/ is the main container
  const srcSubDirs = Array.from(
    new Set(
      detail.tree
        .filter((n) => n.type === "tree" && /^src\/[^/]+$/.test(n.path))
        .map((n) => n.path)
    )
  );

  const rootFiles = detail.tree
    .filter((n) => n.type === "blob" && !n.path.includes("/"))
    .map((n) => n.path);

  const candidateDirs = srcSubDirs.length >= 2 ? [...srcSubDirs, ...topDirs.filter((d) => d !== "src")] : topDirs;
  const allDirs = candidateDirs.length > 0 ? candidateDirs : ["root"];

  const classify = (dir: string): "ui" | "api" | "core" | "data" | "infra" => {
    const d = dir.toLowerCase();
    if (/(app|pages|ui|frontend|client|components|views|web|cli|cmd|bin)/.test(d)) return "ui";
    if (/(api|server|routes|controllers|backend|endpoints|rpc|graphql|middleware)/.test(d)) return "api";
    if (/(db|database|prisma|supabase|models|schema|migrations|store|storage|data)/.test(d)) return "data";
    if (/(test|spec|scripts|docs|examples|docker|deploy|infra|ci|github|benchmarks)/.test(d)) return "infra";
    return "core";
  };

  const buckets: Record<"ui" | "api" | "core" | "data" | "infra", string[]> = {
    ui: [],
    api: [],
    core: [],
    data: [],
    infra: [],
  };

  for (const dir of allDirs.slice(0, 22)) {
    buckets[classify(dir)].push(dir);
  }

  // Ensure workflows/config appear in infra if present
  if (detail.tree.some((n) => n.path.startsWith(".github/workflows"))) {
    buckets.infra.unshift(".github/workflows");
  }
  const keyManifest = rootFiles.find((f) =>
    ["package.json", "pyproject.toml", "Cargo.toml", "go.mod", "Dockerfile"].includes(f)
  );
  if (keyManifest && !buckets.infra.includes(keyManifest)) {
    buckets.infra.push(keyManifest);
  }

  const nodePaths: Record<string, string> = {};
  const lines: string[] = [
    "flowchart TD",
    `  REPO["${sanitizeNodeLabel(detail.repo.full_name)}"]`,
  ];
  nodePaths["REPO"] = "";

  let idCounter = 1;
  const nextId = (prefix: string) => `${prefix}${idCounter++}`;

  const uiIds: string[] = [];
  const apiIds: string[] = [];
  const coreIds: string[] = [];
  const dataIds: string[] = [];
  const infraIds: string[] = [];

  if (buckets.ui.length > 0) {
    lines.push('  subgraph UI["Interface & Entry Points"]');
    for (const p of buckets.ui.slice(0, 4)) {
      const id = nextId("UI");
      nodePaths[id] = p;
      uiIds.push(id);
      lines.push(`    ${id}["${sanitizeNodeLabel(p)}"]`);
    }
    lines.push("  end");
  }

  if (buckets.api.length > 0) {
    lines.push('  subgraph API["Server & API Layer"]');
    for (const p of buckets.api.slice(0, 4)) {
      const id = nextId("API");
      nodePaths[id] = p;
      apiIds.push(id);
      lines.push(`    ${id}["${sanitizeNodeLabel(p)}"]`);
    }
    lines.push("  end");
  }

  if (buckets.core.length > 0) {
    lines.push('  subgraph CORE["Core Modules & Logic"]');
    for (const p of buckets.core.slice(0, 5)) {
      const id = nextId("CORE");
      nodePaths[id] = p;
      coreIds.push(id);
      lines.push(`    ${id}["${sanitizeNodeLabel(p)}"]`);
    }
    lines.push("  end");
  } else if (uiIds.length === 0 && apiIds.length === 0) {
    // Small single-folder / file repository fallback
    const filesToShow = rootFiles.slice(0, 5);
    lines.push('  subgraph CORE["Repository Files"]');
    for (const f of filesToShow) {
      const id = nextId("FILE");
      nodePaths[id] = f;
      coreIds.push(id);
      lines.push(`    ${id}["${sanitizeNodeLabel(f)}"]`);
    }
    lines.push("  end");
  }

  if (buckets.data.length > 0) {
    lines.push('  subgraph DATA["Data, Models & Schemas"]');
    for (const p of buckets.data.slice(0, 4)) {
      const id = nextId("DATA");
      nodePaths[id] = p;
      dataIds.push(id);
      lines.push(`    ${id}["${sanitizeNodeLabel(p)}"]`);
    }
    lines.push("  end");
  }

  if (buckets.infra.length > 0) {
    lines.push('  subgraph INFRA["Config, Tests & Tooling"]');
    for (const p of buckets.infra.slice(0, 4)) {
      const id = nextId("INFRA");
      nodePaths[id] = p;
      infraIds.push(id);
      lines.push(`    ${id}["${sanitizeNodeLabel(p)}"]`);
    }
    lines.push("  end");
  }

  // Connect layers logically
  const entryTargets = uiIds.length > 0 ? uiIds : apiIds.length > 0 ? apiIds : coreIds;
  for (const t of entryTargets.slice(0, 3)) {
    lines.push(`  REPO --> ${t}`);
  }

  if (uiIds.length > 0 && apiIds.length > 0) {
    lines.push(`  ${uiIds[0]} --> ${apiIds[0]}`);
  }
  if (uiIds.length > 0 && coreIds.length > 0) {
    lines.push(`  ${uiIds[0]} --> ${coreIds[0]}`);
  }
  if (apiIds.length > 0 && coreIds.length > 0) {
    lines.push(`  ${apiIds[0]} --> ${coreIds[0]}`);
  }
  if (coreIds.length > 0 && dataIds.length > 0) {
    lines.push(`  ${coreIds[0]} --> ${dataIds[0]}`);
  } else if (apiIds.length > 0 && dataIds.length > 0) {
    lines.push(`  ${apiIds[0]} --> ${dataIds[0]}`);
  }
  if (infraIds.length > 0) {
    lines.push(`  REPO -.-> ${infraIds[0]}`);
  }

  lines.push(
    "  classDef repoRoot fill:#18181b,stroke:#10b981,color:#fafafa,stroke-width:2px;",
    "  class REPO repoRoot;"
  );

  const detectedStack = detectStackFromTree(detail);
  const layers = [
    uiIds.length > 0
      ? {
          name: "Interface & Entry Points",
          paths: buckets.ui.slice(0, 4),
          role: "User-facing pages, UI components, or CLI entry commands",
        }
      : null,
    apiIds.length > 0
      ? {
          name: "Server & API Layer",
          paths: buckets.api.slice(0, 4),
          role: "Request routing, server handlers, and external integration boundaries",
        }
      : null,
    coreIds.length > 0
      ? {
          name: "Core Modules & Logic",
          paths: buckets.core.slice(0, 5),
          role: "Primary business logic, libraries, and domain abstractions",
        }
      : null,
    dataIds.length > 0
      ? {
          name: "Data, Models & Schemas",
          paths: buckets.data.slice(0, 4),
          role: "Database schemas, migrations, models, and state persistence",
        }
      : null,
    infraIds.length > 0
      ? {
          name: "Config, Tests & Tooling",
          paths: buckets.infra.slice(0, 4),
          role: "Build manifests, CI workflows, automated tests, and documentation",
        }
      : null,
  ].filter((x): x is NonNullable<typeof x> => Boolean(x));

  return {
    mermaidCode: lines.join("\n"),
    explanation: `Architecture diagram generated directly from ${detail.repo.full_name}'s live GitHub file tree (${detail.tree.length} indexed entries across ${detectedStack.join(", ") || detail.repo.language || "source files"}). Click any node to open or inspect that exact directory/file.`,
    layers,
    nodePaths,
    detectedStack,
    generatedBy: "tree-analyzer",
    generatedAt: new Date().toISOString(),
  };
}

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
  const condensedTree = detail.tree
    .slice(0, 120)
    .map((n) => `${n.type === "tree" ? "[DIR]" : "[FILE]"} ${n.path}`)
    .join("\n");

  const systemPrompt =
    "You are GitDiagram, an expert software architecture visualizer. Given a real GitHub repository file tree and README, output a valid Mermaid flowchart TD diagram showing real subsystems and how data/control flows between them. Return strictly valid JSON.";

  const userPrompt = `Analyze ${detail.repo.full_name} and produce JSON with exact keys:
- mermaidCode (string: valid Mermaid 'flowchart TD' diagram with 2-4 subgraphs, max 16 nodes, clean alphanumeric node IDs like N1, N2, labels in ["..."], NO HTML tags, NO parentheses inside unquoted labels)
- explanation (string: 2-3 sentence architectural walkthrough)
- layers (array of { name, paths: string[], role: string })
- nodePaths (object mapping each Mermaid node ID like "N1" to its real relative path in the repo tree, e.g. "src/app" or "package.json")

Repository: ${detail.repo.full_name}
Description: ${detail.repo.description || "N/A"}
Detected Stack: ${detectedStack.join(", ")}
File Tree:
${condensedTree}

README Excerpt:
${(detail.readme || "").slice(0, 1600)}`;

  const aiRes = await callAIJson<{
    mermaidCode: string;
    explanation: string;
    layers: { name: string; paths: string[]; role: string }[];
    nodePaths: Record<string, string>;
  }>(systemPrompt, userPrompt);

  if (
    aiRes &&
    typeof aiRes.data.mermaidCode === "string" &&
    /^(flowchart|graph)\s+/m.test(aiRes.data.mermaidCode.trim())
  ) {
    const result: GitDiagramResult = {
      mermaidCode: aiRes.data.mermaidCode.trim(),
      explanation: aiRes.data.explanation || "AI-analyzed repository architecture diagram.",
      layers: Array.isArray(aiRes.data.layers) ? aiRes.data.layers : [],
      nodePaths: aiRes.data.nodePaths || {},
      detectedStack,
      generatedBy: "ai",
      provider: aiRes.provider,
      generatedAt: new Date().toISOString(),
    };
    diagramCache.set(key, { data: result, expiresAt: Date.now() + DIAGRAM_TTL_MS });
    return result;
  }

  const deterministic = buildDeterministicDiagram(detail);
  diagramCache.set(key, { data: deterministic, expiresAt: Date.now() + DIAGRAM_TTL_MS });
  return deterministic;
}

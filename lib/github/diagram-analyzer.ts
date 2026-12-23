import type {
  GitDiagramEdge,
  GitDiagramGroup,
  GitDiagramNode,
  GitDiagramResult,
  GitHubRepoFullDetail,
  GitHubTreeNode,
} from "@/types/database";
import { detectStackFromTree } from "@/lib/github/diagram-core";

export interface AnalyzedRepoContext {
  nodes: GitDiagramNode[];
  edges: GitDiagramEdge[];
  groups: GitDiagramGroup[];
  detectedStack: string[];
  analyzedFilesCount: number;
  importEdgesCount: number;
  routePaths: string[];
  actorLabel: string;
  actorEdgeLabel: string;
  fileRolesSummary: string[];
}

interface ParsedFileInfo {
  path: string;
  content: string;
  imports: { spec: string; symbols: string[] }[];
  apiCalls: string[];
  exports: string[];
  kind: GitDiagramNode["kind"];
  title: string;
  fileName: string;
  score: number;
}

const CODE_EXT_RE = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|vue|svelte)$/i;
const SKIP_PATH_RE =
  /(^|\/)(node_modules|\.next|\.git|dist|build|out|coverage|__pycache__|\.venv|venv|vendor|target|public|static|assets|images|fonts|migrations|fixtures|mocks|__mocks__|__tests__|tests?|specs?|e2e)\//i;
const SKIP_FILE_RE =
  /(\.d\.ts|\.min\.(js|css)|\.map|\.test\.|\.spec\.|_test\.(go|py|rs)|^test_.*\.py|eslint\.config|next-env\.d|postcss\.config|tailwind\.config|tsconfig|jest\.config|vitest\.config|playwright\.config|prettier|babel\.config|vite\.config|next\.config|middleware\.d\.|setupTests|globals\.css|favicon|icon\.svg)/i;

function buildRawUrl(owner: string, repo: string, branch: string, path: string): string {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  return `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/${encodeURIComponent(branch)}/${encodedPath}`;
}

function splitIdentifierWords(raw: string): string[] {
  return raw
    .replace(/\.(tsx?|jsx?|mjs|cjs|py|go|rs|vue|svelte)$/i, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\-./]+/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);
}

function titleCase(words: string[]): string {
  if (words.length === 0) return "Module";
  const joined = words
    .map((w, i) => {
      const lower = w.toLowerCase();
      if (["api", "ui", "cli", "db", "sql", "llm", "ai", "pdf", "svg", "css", "html", "json", "url", "id", "ci", "osv", "cve", "mvp", "ssr", "sdk", "auth"].includes(lower)) {
        return lower.toUpperCase();
      }
      if (i === 0) return lower.charAt(0).toUpperCase() + lower.slice(1);
      return lower;
    })
    .join(" ");
  return joined.slice(0, 26);
}

function singularize(word: string): string {
  const lower = word.toLowerCase();
  if (lower.endsWith("ies") && lower.length > 4) return lower.slice(0, -3) + "y";
  if (lower.endsWith("sses")) return lower;
  if (lower.endsWith("s") && lower.length > 3 && !lower.endsWith("ss") && !lower.endsWith("us") && !lower.endsWith("is")) {
    return lower.slice(0, -1);
  }
  return lower;
}

function isNextRoutePath(path: string): boolean {
  return /(^|\/)app\/(.+\/)?(page|route|layout)\.(tsx?|jsx?)$/i.test(path);
}

function classifyFileKind(path: string, content = ""): GitDiagramNode["kind"] {
  const p = path.toLowerCase();
  const base = p.split("/").pop() || "";

  if (/(^|\/)(app|pages)\/api\/.+\.(ts|tsx|js|jsx|py)$/i.test(p) || /\/route\.(ts|tsx|js|jsx)$/.test(p)) {
    return "api";
  }
  if (/(^|\/)(routes?|controllers?|endpoints?|handlers?|server|api)\//i.test(p) || /@app\.(get|post|put|delete|route)\(|fastapi\(|express\(|hono\(/i.test(content)) {
    return "api";
  }
  if (/(^|\/)(app|pages)\/.+\.(tsx?|jsx?)$/.test(p) && /(page|index)\./.test(base)) {
    return "page";
  }
  if (/\.(vue|svelte)$/.test(p) || /(^|\/)(views|screens)\//.test(p)) {
    return "page";
  }
  if (/(^|\/)(components|ui|widgets)\//.test(p) || (/\.tsx$/.test(p) && !/(^|\/)app\//.test(p))) {
    return "component";
  }
  if (/(^|\/)(data|db|database|models|schemas?|prisma|supabase|migrations|seed|catalog|store|stores|repositories|fixtures)\//i.test(p) || /schema\.prisma|supabase|drizzle|mongoose|sqlalchemy|models\.py/i.test(p)) {
    return "data";
  }
  if (/(^|\/)(config|scripts|cli|cmd|bin|middleware)\//i.test(p) || /(^|\/)(main|cli|index)\.(py|go|rs)$/.test(p)) {
    return "infra";
  }
  return "service";
}

function humanizeFileNode(path: string, kind: GitDiagramNode["kind"], content = ""): { title: string; fileName: string } {
  const parts = path.split("/");
  const fileName = parts[parts.length - 1] || path;
  const baseNoExt = fileName.replace(/\.(tsx?|jsx?|mjs|cjs|py|go|rs|vue|svelte)$/i, "");
  const lowerPath = path.toLowerCase();

  // Next.js App Router pages & API routes
  const appMatch = /(?:^|\/)app\/(.*)\/(page|route|layout)\.(tsx?|jsx?)$/i.exec(path);
  const rootAppMatch = /^(?:src\/)?app\/(page|route|layout)\.(tsx?|jsx?)$/i.exec(path);

  if (rootAppMatch) {
    const type = rootAppMatch[1].toLowerCase();
    if (type === "page") return { title: "Home page", fileName };
    if (type === "layout") return { title: "App layout", fileName };
    if (type === "route") return { title: "Root API", fileName };
  }

  if (appMatch) {
    const routeSegs = appMatch[1]
      .split("/")
      .filter((s) => s && !s.startsWith("(") && !s.startsWith("_"));
    const type = appMatch[2].toLowerCase();

    if (type === "route") {
      const apiSegs = routeSegs.filter((s) => s.toLowerCase() !== "api" && !s.startsWith("["));
      const last = apiSegs[apiSegs.length - 1] || "endpoint";
      return { title: `${titleCase(splitIdentifierWords(singularize(last)))} API`, fileName };
    }

    const hasDynamic = routeSegs.some((s) => s.startsWith("["));
    const staticSegs = routeSegs.filter((s) => !s.startsWith("["));
    const lastStatic = staticSegs[staticSegs.length - 1];

    if (hasDynamic && lastStatic) {
      return { title: `${titleCase(splitIdentifierWords(singularize(lastStatic)))} detail`, fileName };
    }
    if (lastStatic) {
      const label = titleCase(splitIdentifierWords(lastStatic));
      return {
        title: /(page|list|listing|guide|report|dashboard|setting|overview)/i.test(label)
          ? label
          : `${label} page`,
        fileName,
      };
    }
  }

  // Pages Router
  const pagesMatch = /(?:^|\/)pages\/(.*)\.(tsx?|jsx?)$/i.exec(path);
  if (pagesMatch && kind === "page") {
    const seg = pagesMatch[1].split("/").filter((s) => s !== "index" && !s.startsWith("[")).pop();
    if (!seg) return { title: "Home page", fileName };
    return { title: `${titleCase(splitIdentifierWords(seg))} page`, fileName };
  }

  // Common well-known libraries/clients
  const lowerBase = baseNoExt.toLowerCase();
  if (lowerBase === "supabase") return { title: "Supabase", fileName };
  if (lowerBase === "prisma") return { title: "Prisma DB", fileName };
  if (lowerBase === "drizzle") return { title: "Drizzle DB", fileName };
  if (lowerBase === "redis") return { title: "Redis cache", fileName };
  if (lowerBase === "firebase") return { title: "Firebase", fileName };
  if (lowerBase === "auth" && kind === "service") return { title: "Auth service", fileName };
  if (lowerBase === "provider" && /openai|gemini|anthropic|groq/i.test(content)) {
    return { title: "AI provider", fileName };
  }
  if (lowerBase === "index" || lowerBase === "main" || lowerBase === "mod") {
    const parent = parts[parts.length - 2];
    if (parent && parent !== "src") {
      return { title: `${titleCase(splitIdentifierWords(parent))} entry`, fileName };
    }
    return { title: "App entry", fileName };
  }

  // Humanize by filename + role suffix
  const words = splitIdentifierWords(baseNoExt);
  const rawTitle = titleCase(words);

  if (kind === "data") {
    if (/(data|catalog|schema|model|store|db|update)/i.test(lowerBase)) {
      return {
        title: /(data|schema|model|store|db)/i.test(lowerBase)
          ? rawTitle
          : `${rawTitle} data`,
        fileName,
      };
    }
    if (lowerPath.includes("/data/")) return { title: `${rawTitle} data`, fileName };
  }

  if (kind === "service") {
    if (/(reward|scor|rank|engin|pars|analyz|scan|audit|ingestor|search|match|calc)/i.test(lowerBase)) {
      if (/(engine|analyzer|scanner|audit|scorer|parser|client|provider|service)/i.test(lowerBase)) {
        return { title: rawTitle, fileName };
      }
      if (/reward|calc|math|pricing/.test(lowerBase)) return { title: `${rawTitle.replace(/\bengine\b/i, "").trim() || "Rewards"} engine`, fileName };
      if (/scor/.test(lowerBase)) return { title: "Ranking scores", fileName };
      if (/rank/.test(lowerBase)) return { title: `${rawTitle.replace(/\branks?\b/i, "").trim() || "Card"} rankings`, fileName };
      if (/change|track|event|log/.test(lowerBase)) return { title: `${rawTitle.replace(/\btracking\b/i, "").trim() || "Change"} tracking`, fileName };
      if (/spend|rule|policy|config/.test(lowerBase)) return { title: `${rawTitle.replace(/\brules?\b/i, "").trim() || "Spend"} rules`, fileName };
    }
    if (lowerBase === "utils" || lowerBase === "helpers") return { title: "Utilities", fileName };
    if (lowerBase === "types" || lowerBase === "database") return { title: "Shared types", fileName };
  }

  return { title: rawTitle, fileName };
}

function candidateScore(node: GitHubTreeNode): number {
  if (node.type !== "blob") return -1;
  const p = node.path;
  if (!CODE_EXT_RE.test(p)) return -1;
  if (SKIP_PATH_RE.test(p)) return -1;
  const fileName = p.split("/").pop() || "";
  if (SKIP_FILE_RE.test(fileName)) return -1;
  if (node.size && node.size > 120_000) return -1;

  const lower = p.toLowerCase();
  let score = 20;

  if (/^(src\/)?app\/page\.(tsx?|jsx?)$/.test(lower)) score += 90;
  else if (/^(src\/)?app\/[^/]+\/page\.(tsx?|jsx?)$/.test(lower)) score += 75;
  else if (/^(src\/)?app\/.+\/page\.(tsx?|jsx?)$/.test(lower)) score += 62;
  else if (/\/route\.(ts|tsx|js|jsx)$/.test(lower)) score += 72;
  else if (/^(src\/)?app\/layout\.(tsx?|jsx?)$/.test(lower)) score += 25;

  if (/^pages\/(?!_app|_document).+\.(tsx?|jsx?)$/.test(lower)) score += 65;
  if (/(^|\/)(lib|core|services?|engines?|domain|server|api)\//.test(lower)) score += 68;
  if (/(^|\/)(data|db|models|schemas?|store|stores)\//.test(lower)) score += 64;
  if (/(^|\/)(components|views|screens|features|modules|hooks)\//.test(lower)) score += 52;
  if (/(^|\/)(cmd|pkg|internal|cli)\//.test(lower)) score += 60;
  if (/^(src\/)?(main|app|server|index|cli)\.(py|go|rs|ts|js)$/.test(lower)) score += 80;

  // Penalize tiny UI primitives like button.tsx, badge.tsx, input.tsx, cn.ts
  if (/(^|\/)ui\/(button|badge|input|card|dialog|modal|select|checkbox|label|separator|skeleton|tooltip|avatar|cn|icon)/i.test(lower)) {
    score -= 45;
  }
  if (/\/(cn|icons?|constants?|fonts?|theme|styles?|brand-logo)\.(ts|tsx|js|jsx)$/i.test(lower)) {
    score -= 35;
  }

  // Slight preference for shallower core files
  const depth = p.split("/").length;
  score -= Math.max(0, depth - 3) * 4;

  // Prefer substantive files
  if (node.size && node.size > 1500 && node.size < 40_000) score += 8;
  if (node.size && node.size < 250) score -= 12;

  return score;
}

function parseImports(path: string, content: string): { spec: string; symbols: string[] }[] {
  const imports: { spec: string; symbols: string[] }[] = [];
  const ext = path.split(".").pop()?.toLowerCase() || "";

  if (["ts", "tsx", "js", "jsx", "mjs", "cjs", "vue", "svelte"].includes(ext)) {
    // Named/default/namespace ES imports & re-exports
    const esRe =
      /(?:import|export)\s+(?:type\s+)?([\s\S]*?)\s+from\s+["']([^"']+)["']/g;
    let m: RegExpExecArray | null;
    while ((m = esRe.exec(content)) !== null) {
      const clause = m[1] || "";
      const spec = m[2];
      if (!spec.startsWith(".") && !spec.startsWith("@/") && !spec.startsWith("~/")) continue;
      // Skip pure type-only imports to keep runtime architecture clean
      if (/^import\s+type\s/.test(m[0])) continue;
      const symbols = clause
        .replace(/[{}*]/g, " ")
        .replace(/\bas\s+\w+/g, "")
        .replace(/\btype\s+\w+/g, "")
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s && /^[a-zA-Z_$][\w$]*$/.test(s))
        .slice(0, 6);
      imports.push({ spec, symbols });
    }

    // Dynamic imports & require
    const dynRe = /(?:require|import)\s*\(\s*["']([^"']+)["']\s*\)/g;
    while ((m = dynRe.exec(content)) !== null) {
      const spec = m[1];
      if (spec.startsWith(".") || spec.startsWith("@/") || spec.startsWith("~/")) {
        imports.push({ spec, symbols: [] });
      }
    }
  } else if (ext === "py") {
    const fromRe = /^from\s+(\.{0,3}[\w.]+)\s+import\s+([^\n#]+)/gm;
    let m: RegExpExecArray | null;
    while ((m = fromRe.exec(content)) !== null) {
      const symbols = m[2]
        .replace(/[()]/g, "")
        .split(",")
        .map((s) => s.trim().split(/\s+as\s+/)[0].trim())
        .filter((s) => s && s !== "*")
        .slice(0, 6);
      imports.push({ spec: m[1], symbols });
    }
    const impRe = /^import\s+([\w.]+)/gm;
    while ((m = impRe.exec(content)) !== null) {
      imports.push({ spec: m[1], symbols: [] });
    }
  } else if (ext === "rs") {
    const modRe = /(?:pub\s+)?mod\s+(\w+)\s*;/g;
    let m: RegExpExecArray | null;
    while ((m = modRe.exec(content)) !== null) {
      imports.push({ spec: `./${m[1]}`, symbols: [m[1]] });
    }
    const useRe = /use\s+crate::([\w:]+)/g;
    while ((m = useRe.exec(content)) !== null) {
      const parts = m[1].split("::");
      imports.push({ spec: `crate:${parts[0]}`, symbols: [parts[parts.length - 1]] });
    }
  } else if (ext === "go") {
    const goRe = /"([^"\n]+)"/g;
    const importBlock = content.match(/import\s*\(([\s\S]*?)\)/);
    if (importBlock) {
      let m: RegExpExecArray | null;
      while ((m = goRe.exec(importBlock[1])) !== null) {
        if (m[1].includes("/")) imports.push({ spec: m[1], symbols: [] });
      }
    }
  }

  return imports;
}

function parseApiCalls(content: string): string[] {
  const calls = new Set<string>();
  const re = /fetch\s*\(\s*[`"'](\/api\/[a-zA-Z0-9_/\-${}]+)[`"']/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    calls.add(m[1].split("?")[0]);
  }
  return Array.from(calls);
}

function parseExports(content: string): string[] {
  const out: string[] = [];
  const re = /export\s+(?:async\s+)?(?:function|const|class|default\s+function)\s+([A-Za-z_][\w]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    out.push(m[1]);
    if (out.length >= 6) break;
  }
  return out;
}

function normalizePosix(path: string): string {
  const parts = path.split("/");
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") stack.pop();
    else stack.push(part);
  }
  return stack.join("/");
}

function resolveImportToPath(
  fromPath: string,
  spec: string,
  allFileSet: Set<string>,
  hasSrcPrefix: boolean
): string | null {
  const tryCandidates = (base: string): string | null => {
    const clean = normalizePosix(base).replace(/\.(js|jsx|mjs|cjs)$/, "");
    const exts = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".py", ".go", ".rs", ".vue", ".svelte", "/index.ts", "/index.tsx", "/index.js", "/__init__.py", "/mod.rs"];
    for (const ext of exts) {
      const candidate = clean + ext;
      if (allFileSet.has(candidate)) return candidate;
    }
    return null;
  };

  // JS/TS aliases
  if (spec.startsWith("@/") || spec.startsWith("~/")) {
    const rest = spec.slice(2);
    return (
      (hasSrcPrefix ? tryCandidates(`src/${rest}`) : null) ||
      tryCandidates(rest) ||
      tryCandidates(`src/${rest}`)
    );
  }

  // Relative JS/TS/Rust mod
  if (spec.startsWith(".")) {
    // Python relative imports like ".models" or "..utils"
    if (/^\.+[a-zA-Z0-9_]+$/.test(spec) && !spec.startsWith("./") && !spec.startsWith("../")) {
      const dots = spec.match(/^\.+/)?.[0].length || 1;
      const mod = spec.slice(dots).replace(/\./g, "/");
      const dirParts = fromPath.split("/").slice(0, -1);
      const upParts = dirParts.slice(0, Math.max(0, dirParts.length - (dots - 1)));
      return tryCandidates([...upParts, mod].join("/"));
    }
    const dir = fromPath.split("/").slice(0, -1).join("/");
    return tryCandidates(`${dir}/${spec}`);
  }

  // Rust crate::foo
  if (spec.startsWith("crate:")) {
    const mod = spec.slice(6);
    return tryCandidates(`src/${mod}`) || tryCandidates(mod);
  }

  // Python absolute dotted import
  if (/^[a-zA-Z_][\w.]*$/.test(spec)) {
    const asPath = spec.replace(/\./g, "/");
    return tryCandidates(asPath) || tryCandidates(`src/${asPath}`);
  }

  // Go internal package suffix match
  if (spec.includes("/")) {
    const tail = spec.split("/").slice(-2).join("/");
    for (const f of allFileSet) {
      if (f.includes(`/${tail}/`) || f.startsWith(`${tail}/`)) return f;
    }
  }

  return null;
}

function inferEdgeLabel(
  from: ParsedFileInfo,
  to: ParsedFileInfo,
  symbols: string[],
  isApiCall: boolean
): { label: string; dashed: boolean } {
  if (isApiCall) return { label: "calls API", dashed: false };

  const symJoined = symbols.join(" ").toLowerCase();
  const toBase = to.fileName.replace(/\.\w+$/, "").toLowerCase();
  const fromBase = from.fileName.replace(/\.\w+$/, "").toLowerCase();

  // Database / storage
  if (toBase.includes("supabase") || symJoined.includes("supabase")) {
    if (/report|submit|save|post|insert|write|create/.test(fromBase + symJoined)) {
      return { label: "stores data", dashed: false };
    }
    return { label: "queries database", dashed: false };
  }
  if (/prisma|drizzle|firebase|redis|db|database|mongo|sqlite/.test(toBase)) {
    return { label: "queries database", dashed: false };
  }

  // Direct symbol verb cues
  const firstSym = symbols[0] || "";
  if (/^(calculate|compute)/i.test(firstSym)) {
    const target = singularize(toBase.replace(/(engine|service|util|lib|core)/g, "") || "values");
    return { label: `computes ${target}`.slice(0, 22), dashed: false };
  }
  if (/^(rank|score)/i.test(firstSym) || /scor|rank/.test(toBase)) {
    return { label: "ranks & scores", dashed: false };
  }
  if (/^(eval|check|validate|verify)/i.test(firstSym) || /rule|policy|spend/.test(toBase)) {
    return { label: `evaluates ${toBase.replace(/(rules?|policy|lib)/g, "").trim() || "rules"}`.slice(0, 22), dashed: false };
  }
  if (/^(track|log|record)/i.test(firstSym) || /change|event|track|audit/.test(toBase)) {
    return { label: `tracks ${toBase.replace(/(tracking|service|lib)/g, "").trim() || "changes"}`.slice(0, 22), dashed: false };
  }
  if (/^(fetch|load|get|read)/i.test(firstSym)) {
    const noun = toBase.replace(/(data|catalog|service|api|client)/g, "").trim() || "data";
    return { label: `loads ${noun}`.slice(0, 22), dashed: to.kind === "data" };
  }
  if (/^(scan|analyze|inspect|parse|ingest)/i.test(firstSym)) {
    return { label: "analyzes repo", dashed: false };
  }

  // Relation by file kinds
  if (from.kind === "page" && to.kind === "component") {
    const noun = splitIdentifierWords(toBase).slice(-1)[0]?.toLowerCase() || "view";
    return { label: `renders ${noun}`.slice(0, 22), dashed: false };
  }
  if (to.kind === "data") {
    if (/(catalog|seed|config|data|update)/.test(toBase)) {
      return { label: `loads ${toBase.replace(/data/g, "").trim() || "data"}`.slice(0, 22), dashed: true };
    }
    return { label: "reads data", dashed: true };
  }
  if (to.kind === "api") return { label: "calls API", dashed: false };
  if (from.kind === "api" && to.kind === "service") return { label: "delegates logic", dashed: false };
  if (toBase.includes("reward")) return { label: "calculates rewards", dashed: false };
  if (toBase.includes("rating")) return { label: "computes ratings", dashed: false };
  if (toBase.includes("provider") || toBase.includes("ai")) return { label: "calls AI model", dashed: false };
  if (toBase.includes("util") || toBase.includes("helper")) return { label: "uses helpers", dashed: true };

  // Fallback using target title noun
  const targetShort = to.title.toLowerCase().split(/\s+/).slice(0, 2).join(" ");
  return { label: `uses ${targetShort}`.slice(0, 22), dashed: false };
}

function chooseGroupForNode(node: ParsedFileInfo, allNodes: ParsedFileInfo[]): { id: string; label: string; tone: GitDiagramGroup["tone"] } {
  const p = node.path.toLowerCase();
  const hasApiNodes = allNodes.some((n) => n.kind === "api");
  const hasPageNodes = allNodes.some((n) => n.kind === "page");
  const hasDataNodes = allNodes.some((n) => n.kind === "data");

  // Domain-specific grouping cues first when strongly signaled
  if (node.kind === "api" || /report|audit|security|scan|research|changelog|change|methodolog|docs|supabase|webhook/.test(p)) {
    if (node.kind === "api" || /supabase|report|audit|security|scan/.test(p)) {
      return {
        id: "api",
        label: hasApiNodes ? "API & INTEGRATIONS" : "SERVICES & REPORTS",
        tone: "rose",
      };
    }
  }

  if (node.kind === "page" || node.kind === "component") {
    if (/(compar|calc|reward|rank|score|best|metric|chart|analytic|dashboard)/.test(p)) {
      return { id: "analytics", label: "ANALYTICS & ACTIONS", tone: "emerald" };
    }
    if (/(change|report|method|about|doc|blog|wiki|help|faq)/.test(p)) {
      return { id: "api", label: hasApiNodes ? "API & REPORTS" : "INFO & REPORTS", tone: "rose" };
    }
    return {
      id: "ui",
      label: hasPageNodes ? "DISCOVERY & UI" : "COMPONENTS & VIEWS",
      tone: "blue",
    };
  }

  if (node.kind === "data") {
    if (/(supabase|prisma|drizzle|db|database|sql|mongo|redis)/.test(p)) {
      return { id: "api", label: hasApiNodes ? "API & STORAGE" : "DATA & STORAGE", tone: "rose" };
    }
    return { id: "data", label: "DATA & MODELS", tone: "amber" };
  }

  if (/(reward|scor|rank|rate|pricing|calc|spend|rule|policy|eval|metric|graph|diagram|ingest|engine)/.test(p)) {
    return { id: "engine", label: "CORE ENGINE & LOGIC", tone: "emerald" };
  }

  if (node.kind === "infra") {
    return { id: "infra", label: "ENTRY & TOOLING", tone: "violet" };
  }

  return {
    id: hasDataNodes ? "core" : "data",
    label: "CORE INTELLIGENCE",
    tone: "amber",
  };
}

function detectActor(detail: GitHubRepoFullDetail, nodes: GitDiagramNode[]): { label: string; edgeLabel: string } {
  const stack = detectStackFromTree(detail).join(" ").toLowerCase();
  const hasPages = nodes.some((n) => n.kind === "page");
  const hasApi = nodes.some((n) => n.kind === "api");
  const hasCli = detail.tree.some((n) => /(^|\/)(cli|cmd|bin)\//i.test(n.path));

  if (hasPages) return { label: "Visitor", edgeLabel: "browses app" };
  if (hasApi && !hasPages) return { label: "Client", edgeLabel: "sends requests" };
  if (hasCli) return { label: "Developer", edgeLabel: "runs commands" };
  if (/python|rust|go/.test(stack) && !hasPages) return { label: "Developer", edgeLabel: "invokes library" };
  return { label: "User", edgeLabel: "uses app" };
}

function sanitizeMermaidText(text: string): string {
  return text.replace(/["`<>[\]{}()|]/g, "").replace(/\s+/g, " ").trim().slice(0, 34);
}

export function buildMermaidFromGraph(
  nodes: GitDiagramNode[],
  edges: GitDiagramEdge[],
  groups: GitDiagramGroup[]
): string {
  const lines: string[] = ["flowchart TD"];

  const actorNodes = nodes.filter((n) => n.kind === "actor");
  for (const a of actorNodes) {
    lines.push(`  ${a.id}(("${sanitizeMermaidText(a.title)}"))`);
  }

  const groupStyleMap: Record<GitDiagramGroup["tone"], { fill: string; stroke: string; color: string }> = {
    blue: { fill: "#eef2ff", stroke: "#93c5fd", color: "#1e3a8a" },
    amber: { fill: "#fef3c7", stroke: "#fcd34d", color: "#78350f" },
    rose: { fill: "#ffe4e6", stroke: "#fda4af", color: "#881337" },
    emerald: { fill: "#d1fae5", stroke: "#6ee7b7", color: "#064e3b" },
    violet: { fill: "#f3e8ff", stroke: "#c4b5fd", color: "#4c1d95" },
  };

  for (const group of groups) {
    const memberNodes = group.nodeIds
      .map((id) => nodes.find((n) => n.id === id))
      .filter((n): n is GitDiagramNode => Boolean(n));
    if (memberNodes.length === 0) continue;

    lines.push(`  subgraph ${group.id.toUpperCase()}["${sanitizeMermaidText(group.label)}"]`);
    for (const n of memberNodes) {
      const title = sanitizeMermaidText(n.title);
      const file = sanitizeMermaidText(n.fileName);
      if (file && file !== title) {
        lines.push(`    ${n.id}["<b>${title}</b><br/>${file}"]`);
      } else {
        lines.push(`    ${n.id}["${title}"]`);
      }
    }
    lines.push("  end");
  }

  for (const e of edges) {
    const arrow = e.dashed ? "-.->" : "-->";
    const lbl = sanitizeMermaidText(e.label);
    if (lbl) {
      lines.push(`  ${e.from} ${arrow}|"${lbl}"| ${e.to}`);
    } else {
      lines.push(`  ${e.from} ${arrow} ${e.to}`);
    }
  }

  // Soft tinted group styles
  for (const group of groups) {
    const st = groupStyleMap[group.tone];
    lines.push(
      `  style ${group.id.toUpperCase()} fill:${st.fill},stroke:${st.stroke},stroke-width:1.5px,color:${st.color}`
    );
  }
  if (actorNodes.length > 0) {
    lines.push(`  style ${actorNodes[0].id} fill:#e0e7ff,stroke:#818cf8,stroke-width:2px,color:#1e1b4b`);
  }

  return lines.join("\n");
}

export async function analyzeRepoArchitecture(
  detail: GitHubRepoFullDetail,
  maxFetchFiles = 30
): Promise<AnalyzedRepoContext | null> {
  const [owner, repo] = detail.repo.full_name.split("/");
  const branch = detail.repo.default_branch || "main";
  const allFiles = detail.tree.filter((n) => n.type === "blob").map((n) => n.path);
  const allFileSet = new Set(allFiles);
  const hasSrcPrefix = allFiles.some((f) => f.startsWith("src/"));

  // Rank candidates and pick top source files to inspect
  const ranked = detail.tree
    .map((node) => ({ node, score: candidateScore(node) }))
    .filter((item) => item.score > 25)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxFetchFiles);

  if (ranked.length < 2) return null;

  // Fetch file contents in parallel via raw.githubusercontent.com (0 REST API quota cost)
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7500);

  let fetched: ParsedFileInfo[] = [];
  try {
    const results = await Promise.all(
      ranked.map(async ({ node, score }) => {
        try {
          const res = await fetch(buildRawUrl(owner, repo, branch, node.path), {
            signal: controller.signal,
            next: { revalidate: 1800 },
          });
          if (!res.ok) return null;
          const content = (await res.text()).slice(0, 28_000);
          if (!content || content.includes("\u0000")) return null;
          const kind = classifyFileKind(node.path, content);
          const { title, fileName } = humanizeFileNode(node.path, kind, content);
          return {
            path: node.path,
            content,
            imports: parseImports(node.path, content),
            apiCalls: parseApiCalls(content),
            exports: parseExports(content),
            kind,
            title,
            fileName,
            score,
          } satisfies ParsedFileInfo;
        } catch {
          return null;
        }
      })
    );
    fetched = results.filter((x): x is ParsedFileInfo => Boolean(x));
  } finally {
    clearTimeout(timeout);
  }

  if (fetched.length < 2) return null;

  const infoByPath = new Map<string, ParsedFileInfo>();
  for (const f of fetched) infoByPath.set(f.path, f);

  // Build route map for matching client fetch("/api/...") calls to route.ts files
  const apiRouteByUrl = new Map<string, string>();
  for (const f of fetched) {
    const m = /(?:^|\/)app(\/api\/.+)\/route\.(ts|tsx|js|jsx)$/i.exec(f.path);
    if (m) {
      apiRouteByUrl.set(m[1].toLowerCase(), f.path);
    }
  }

  // Extract real edges among fetched files
  interface RawEdge {
    fromPath: string;
    toPath: string;
    label: string;
    dashed: boolean;
  }

  const rawEdges: RawEdge[] = [];
  const edgeSeen = new Set<string>();
  const degree = new Map<string, number>();

  const bump = (p: string) => degree.set(p, (degree.get(p) || 0) + 1);

  for (const src of fetched) {
    // 1. Static imports
    for (const imp of src.imports) {
      const targetPath = resolveImportToPath(src.path, imp.spec, allFileSet, hasSrcPrefix);
      if (!targetPath || targetPath === src.path) continue;
      const target = infoByPath.get(targetPath);
      if (!target) continue;
      const key = `${src.path}->${targetPath}`;
      if (edgeSeen.has(key)) continue;
      edgeSeen.add(key);
      const { label, dashed } = inferEdgeLabel(src, target, imp.symbols, false);
      rawEdges.push({ fromPath: src.path, toPath: targetPath, label, dashed });
      bump(src.path);
      bump(targetPath);
    }

    // 2. Client fetch("/api/...") -> Next.js route.ts
    for (const apiUrl of src.apiCalls) {
      const normalized = apiUrl.replace(/\$\{[^}]+\}/g, "").replace(/\/+$/, "").toLowerCase();
      for (const [routeUrl, routePath] of apiRouteByUrl.entries()) {
        if (normalized === routeUrl || routeUrl.startsWith(normalized + "/") || normalized.startsWith(routeUrl.replace(/\/\[[^\]]+\]/g, ""))) {
          const key = `${src.path}->${routePath}`;
          if (edgeSeen.has(key) || routePath === src.path) continue;
          edgeSeen.add(key);
          const target = infoByPath.get(routePath);
          if (!target) continue;
          rawEdges.push({ fromPath: src.path, toPath: routePath, label: "calls API", dashed: false });
          bump(src.path);
          bump(routePath);
        }
      }
    }
  }

  // Keep the most connected + highest-importance files (10–20 nodes)
  const selectedFiles = [...fetched]
    .sort((a, b) => {
      const degA = degree.get(a.path) || 0;
      const degB = degree.get(b.path) || 0;
      const routeBonusA = isNextRoutePath(a.path) ? 18 : 0;
      const routeBonusB = isNextRoutePath(b.path) ? 18 : 0;
      return degB * 14 + b.score + routeBonusB - (degA * 14 + a.score + routeBonusA);
    })
    .slice(0, 18);

  const selectedSet = new Set(selectedFiles.map((f) => f.path));

  // Create nodes with clean IDs
  const pathToId = new Map<string, string>();
  const nodes: GitDiagramNode[] = [];
  const groupBuckets = new Map<string, { id: string; label: string; tone: GitDiagramGroup["tone"]; nodeIds: string[] }>();

  selectedFiles.forEach((f, idx) => {
    const id = `N${idx + 1}`;
    pathToId.set(f.path, id);
    const grp = chooseGroupForNode(f, selectedFiles);
    if (!groupBuckets.has(grp.id)) {
      groupBuckets.set(grp.id, { ...grp, nodeIds: [] });
    }
    groupBuckets.get(grp.id)!.nodeIds.push(id);
    nodes.push({
      id,
      title: f.title,
      fileName: f.fileName,
      path: f.path,
      kind: f.kind,
      group: grp.id,
    });
  });

  // Sort groups in logical top-to-bottom visual flow: rose (API/Reports), blue (Discovery/UI), amber (Core/Data), emerald (Engine/Analytics), violet (Tooling)
  const groupOrder: Record<string, number> = {
    ui: 1,
    api: 2,
    infra: 2,
    data: 3,
    core: 3,
    engine: 4,
    analytics: 4,
  };
  const groups: GitDiagramGroup[] = Array.from(groupBuckets.values())
    .filter((g) => g.nodeIds.length > 0)
    .sort((a, b) => (groupOrder[a.id] ?? 5) - (groupOrder[b.id] ?? 5));

  // Translate edges to node IDs (cap to keep diagram legible)
  const edges: GitDiagramEdge[] = rawEdges
    .filter((e) => selectedSet.has(e.fromPath) && selectedSet.has(e.toPath))
    .slice(0, 28)
    .map((e) => ({
      from: pathToId.get(e.fromPath)!,
      to: pathToId.get(e.toPath)!,
      label: e.label,
      dashed: e.dashed,
    }));

  // Add Visitor / Actor entry node connecting to primary entry points
  const actorInfo = detectActor(detail, nodes);
  const actorNode: GitDiagramNode = {
    id: "ACTOR",
    title: actorInfo.label,
    fileName: "",
    path: "",
    kind: "actor",
    group: "",
  };

  const entryCandidates = selectedFiles.filter(
    (f) => f.kind === "page" && /^(src\/)?app\/page\.|home|index/i.test(f.path + f.title)
  );
  const fallbackEntries =
    entryCandidates.length > 0
      ? entryCandidates.slice(0, 1)
      : selectedFiles.filter((f) => f.kind === "page" || f.kind === "api" || f.kind === "infra").slice(0, 2);
  const finalEntries = fallbackEntries.length > 0 ? fallbackEntries : selectedFiles.slice(0, 1);

  for (const entry of finalEntries) {
    edges.unshift({
      from: "ACTOR",
      to: pathToId.get(entry.path)!,
      label: actorInfo.edgeLabel,
      dashed: false,
    });
  }

  const allNodes = [actorNode, ...nodes];
  const detectedStack = detectStackFromTree(detail);
  const routePaths = allFiles.filter((f) => isNextRoutePath(f)).slice(0, 20);
  const fileRolesSummary = selectedFiles.map(
    (f) => `${f.path} [${f.kind}] -> "${f.title}" (exports: ${f.exports.slice(0, 4).join(", ") || "default"})`
  );

  return {
    nodes: allNodes,
    edges,
    groups,
    detectedStack,
    analyzedFilesCount: fetched.length,
    importEdgesCount: rawEdges.filter((e) => selectedSet.has(e.fromPath) && selectedSet.has(e.toPath)).length,
    routePaths,
    actorLabel: actorInfo.label,
    actorEdgeLabel: actorInfo.edgeLabel,
    fileRolesSummary,
  };
}

export async function buildRichCodeDiagram(
  detail: GitHubRepoFullDetail
): Promise<{ diagram: GitDiagramResult; context: AnalyzedRepoContext } | null> {
  const ctx = await analyzeRepoArchitecture(detail, 30);
  if (!ctx || ctx.nodes.length <= 2) return null;

  const nodePaths: Record<string, string> = {};
  for (const n of ctx.nodes) {
    nodePaths[n.id] = n.path;
  }

  const layers = ctx.groups.map((g) => {
    const memberNodes = g.nodeIds
      .map((id) => ctx.nodes.find((n) => n.id === id))
      .filter((n): n is GitDiagramNode => Boolean(n));
    return {
      name: g.label
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase())
        .replace(/\bUi\b/g, "UI")
        .replace(/\bApi\b/g, "API"),
      paths: memberNodes.map((n) => n.path),
      role: memberNodes.map((n) => n.title).slice(0, 5).join(", "),
    };
  });

  const mermaidCode = buildMermaidFromGraph(ctx.nodes, ctx.edges, ctx.groups);

  return {
    context: ctx,
    diagram: {
      mermaidCode,
      explanation: `Traced ${ctx.analyzedFilesCount} real source files and ${ctx.importEdgesCount} live import/API dependencies across ${detail.repo.full_name} (${ctx.detectedStack.join(", ") || detail.repo.language || "source code"}). Hover any node to trace connections or click to inspect the exact file.`,
      layers,
      nodePaths,
      detectedStack: ctx.detectedStack,
      generatedBy: "code-analyzer",
      generatedAt: new Date().toISOString(),
      analyzedFilesCount: ctx.analyzedFilesCount,
      importEdgesCount: ctx.importEdgesCount,
      nodes: ctx.nodes,
      edges: ctx.edges,
      groups: ctx.groups,
    },
  };
}

import {
  fetchGitHubFileContent,
  fetchGitHubRepoFullDetail,
} from "@/lib/github/repo-detail";

export interface SecurityVulnerability {
  id: string;
  packageName: string;
  ecosystem: string;
  version: string;
  summary: string;
  severity: "CRITICAL" | "HIGH" | "MODERATE" | "LOW" | "ADVISORY";
  fixedVersion?: string;
  fixCommand?: string;
  aliases: string[];
  url: string;
}

export interface SecurityHygieneCheck {
  label: string;
  passed: boolean;
  detail: string;
}

export interface SecurityScanResult {
  repoFullName: string;
  ecosystemsScanned: string[];
  manifestsScanned: string[];
  dependenciesCount: number;
  vulnerabilities: SecurityVulnerability[];
  severityCounts: {
    critical: number;
    high: number;
    moderate: number;
    low: number;
    advisory: number;
  };
  hygieneChecks: SecurityHygieneCheck[];
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  osvQueried: boolean;
  osvError?: string;
  scannedAt: string;
}

interface ParsedDependency {
  name: string;
  version: string;
  ecosystem: "npm" | "PyPI" | "crates.io" | "Go";
}

function cleanSemver(raw: string): string {
  return raw.replace(/^[~^>=<v\s]+/, "").split(/[,\s|]/)[0]?.trim() || "";
}

function parsePackageJsonDeps(content: string): ParsedDependency[] {
  try {
    const json = JSON.parse(content) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const merged = { ...(json.dependencies || {}), ...(json.devDependencies || {}) };
    return Object.entries(merged)
      .slice(0, 60)
      .map(([name, ver]) => ({
        name,
        version: cleanSemver(String(ver)),
        ecosystem: "npm" as const,
      }))
      .filter((d) => d.version && /^\d+\.\d+/.test(d.version));
  } catch {
    return [];
  }
}

function parseRequirementsTxt(content: string): ParsedDependency[] {
  const deps: ParsedDependency[] = [];
  for (const line of content.split("\n")) {
    const clean = line.split("#")[0].trim();
    if (!clean || clean.startsWith("-")) continue;
    const match = /^([a-zA-Z0-9_.-]+)\s*(?:==|>=|~=)\s*([a-zA-Z0-9_.-]+)/.exec(clean);
    if (match) {
      deps.push({ name: match[1], version: match[2], ecosystem: "PyPI" });
    }
    if (deps.length >= 45) break;
  }
  return deps;
}

function parsePyprojectToml(content: string): ParsedDependency[] {
  const deps: ParsedDependency[] = [];
  const re = /"([a-zA-Z0-9_.-]+)\s*(?:==|>=|~=|\^)\s*([0-9][a-zA-Z0-9_.-]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    deps.push({ name: m[1], version: m[2], ecosystem: "PyPI" });
    if (deps.length >= 35) break;
  }
  return deps;
}

function parseCargoToml(content: string): ParsedDependency[] {
  const deps: ParsedDependency[] = [];
  const sectionMatch = content.match(/\[dependencies\]([\s\S]*?)(\n\[|$)/);
  if (!sectionMatch) return deps;
  for (const line of sectionMatch[1].split("\n")) {
    const clean = line.split("#")[0].trim();
    const simple = /^([a-zA-Z0-9_-]+)\s*=\s*"([^"]+)"/.exec(clean);
    const obj = /^([a-zA-Z0-9_-]+)\s*=\s*\{[^}]*version\s*=\s*"([^"]+)"/.exec(clean);
    const hit = simple || obj;
    if (hit) {
      const ver = cleanSemver(hit[2]);
      if (/^\d+\.\d+/.test(ver)) {
        deps.push({ name: hit[1], version: ver, ecosystem: "crates.io" });
      }
    }
    if (deps.length >= 35) break;
  }
  return deps;
}

function parseGoMod(content: string): ParsedDependency[] {
  const deps: ParsedDependency[] = [];
  for (const line of content.split("\n")) {
    const m = /^\s*([^\s]+\/[^\s]+)\s+(v\d+\.\d+\.\d+[^\s]*)/.exec(line);
    if (m && !line.includes("module ")) {
      deps.push({ name: m[1], version: m[2].replace(/^v/, ""), ecosystem: "Go" });
    }
    if (deps.length >= 40) break;
  }
  return deps;
}

interface OsvVulnDetail {
  id: string;
  aliases?: string[];
  summary?: string;
  details?: string;
  database_specific?: { severity?: string };
  severity?: { type: string; score: string }[];
  affected?: {
    package?: { name?: string; ecosystem?: string };
    ranges?: {
      type?: string;
      events?: { introduced?: string; fixed?: string }[];
    }[];
  }[];
}

function normalizeSeverity(vuln?: OsvVulnDetail): SecurityVulnerability["severity"] {
  const raw = vuln?.database_specific?.severity?.toUpperCase() || "";
  if (raw === "CRITICAL") return "CRITICAL";
  if (raw === "HIGH") return "HIGH";
  if (raw === "MODERATE" || raw === "MEDIUM") return "MODERATE";
  if (raw === "LOW") return "LOW";

  // Check CVSS vector score if numeric string present
  const scoreStr = vuln?.severity?.[0]?.score || "";
  const num = parseFloat(scoreStr);
  if (Number.isFinite(num)) {
    if (num >= 9.0) return "CRITICAL";
    if (num >= 7.0) return "HIGH";
    if (num >= 4.0) return "MODERATE";
    if (num > 0) return "LOW";
  }

  return "ADVISORY";
}

function extractFixedVersion(vuln: OsvVulnDetail | undefined, pkgName: string): string | undefined {
  if (!vuln?.affected) return undefined;
  for (const aff of vuln.affected) {
    if (aff.package?.name && aff.package.name.toLowerCase() !== pkgName.toLowerCase()) continue;
    for (const r of aff.ranges || []) {
      const fixedEvent = r.events?.find((e) => e.fixed);
      if (fixedEvent?.fixed) return fixedEvent.fixed;
    }
  }
  return undefined;
}

function buildFixCommand(eco: ParsedDependency["ecosystem"], name: string, fixed?: string): string | undefined {
  if (!fixed) return undefined;
  if (eco === "npm") return `npm install ${name}@${fixed}`;
  if (eco === "PyPI") return `pip install "${name}>=${fixed}"`;
  if (eco === "Go") return `go get ${name}@v${fixed}`;
  if (eco === "crates.io") return `cargo update -p ${name}`;
  return undefined;
}

const SEVERITY_ORDER: Record<SecurityVulnerability["severity"], number> = {
  CRITICAL: 0,
  HIGH: 1,
  MODERATE: 2,
  LOW: 3,
  ADVISORY: 4,
};

export async function runRepoSecurityScan(
  owner: string,
  repoName: string
): Promise<SecurityScanResult> {
  const detailRes = await fetchGitHubRepoFullDetail(owner, repoName);
  if (detailRes.error || !detailRes.data) {
    throw new Error(detailRes.error || "Unable to fetch repository.");
  }

  const detail = detailRes.data;
  const allPaths = detail.tree.map((n) => n.path);
  const pathsLower = new Set(allPaths.map((p) => p.toLowerCase()));
  const hasAny = (names: string[]) => names.some((n) => pathsLower.has(n.toLowerCase()));

  const committedSecretsFiles = allPaths.filter((p) => {
    const base = p.split("/").pop()?.toLowerCase() || "";
    return (
      (base === ".env" || base === ".env.local" || base === ".env.production" || base.endsWith(".pem") || base === "id_rsa") &&
      !base.includes("example") &&
      !base.includes("sample") &&
      !base.includes("template")
    );
  });

  const hygieneChecks: SecurityHygieneCheck[] = [
    {
      label: "SECURITY.md Policy",
      passed: hasAny(["security.md", ".github/security.md", "docs/security.md"]),
      detail: hasAny(["security.md", ".github/security.md", "docs/security.md"])
        ? "Vulnerability disclosure policy present"
        : "No SECURITY.md disclosure policy detected",
    },
    {
      label: "Automated Dependency Updates",
      passed: hasAny([
        ".github/dependabot.yml",
        ".github/dependabot.yaml",
        "renovate.json",
        ".renovaterc",
        ".renovaterc.json",
      ]),
      detail: hasAny([
        ".github/dependabot.yml",
        ".github/dependabot.yaml",
        "renovate.json",
        ".renovaterc",
        ".renovaterc.json",
      ])
        ? "Dependabot or Renovate configured"
        : "No Dependabot/Renovate config detected",
    },
    {
      label: "Deterministic Lockfile",
      passed: hasAny([
        "package-lock.json",
        "pnpm-lock.yaml",
        "yarn.lock",
        "bun.lockb",
        "bun.lock",
        "poetry.lock",
        "uv.lock",
        "cargo.lock",
        "go.sum",
      ]),
      detail: hasAny([
        "package-lock.json",
        "pnpm-lock.yaml",
        "yarn.lock",
        "bun.lockb",
        "bun.lock",
        "poetry.lock",
        "uv.lock",
        "cargo.lock",
        "go.sum",
      ])
        ? "Dependency lockfile committed for reproducible installs"
        : "No lockfile detected at repository root",
    },
    {
      label: "Open Source License",
      passed: Boolean(detail.repo.license?.spdx_id),
      detail: detail.repo.license?.name
        ? `Licensed under ${detail.repo.license.name}`
        : "No license detected",
    },
    {
      label: ".gitignore Configured",
      passed: hasAny([".gitignore"]),
      detail: hasAny([".gitignore"])
        ? ".gitignore prevents accidental local artifact commits"
        : "No .gitignore file detected at root",
    },
    {
      label: "No Committed Env / Key Files",
      passed: committedSecretsFiles.length === 0,
      detail:
        committedSecretsFiles.length === 0
          ? "No .env or private key files found in repository tree"
          : `Detected potentially sensitive file(s): ${committedSecretsFiles.slice(0, 3).join(", ")}`,
    },
  ];

  // Collect root + top-level monorepo manifests
  const dependencies: ParsedDependency[] = [];
  const seenDepKey = new Set<string>();
  const ecosystems = new Set<string>();
  const manifestsScanned: string[] = [];

  const manifestDefs: {
    matcher: (p: string) => boolean;
    eco: ParsedDependency["ecosystem"];
    parser: (content: string) => ParsedDependency[];
  }[] = [
    {
      matcher: (p) => p === "package.json" || /^(apps|packages)\/[^/]+\/package\.json$/i.test(p),
      eco: "npm",
      parser: parsePackageJsonDeps,
    },
    {
      matcher: (p) => p === "requirements.txt",
      eco: "PyPI",
      parser: parseRequirementsTxt,
    },
    {
      matcher: (p) => p === "pyproject.toml",
      eco: "PyPI",
      parser: parsePyprojectToml,
    },
    {
      matcher: (p) => p === "go.mod",
      eco: "Go",
      parser: parseGoMod,
    },
    {
      matcher: (p) => p === "cargo.toml",
      eco: "crates.io",
      parser: parseCargoToml,
    },
  ];

  const branch = detail.repo.default_branch || "HEAD";
  const matchedManifests: { path: string; eco: ParsedDependency["ecosystem"]; parser: (c: string) => ParsedDependency[] }[] = [];

  for (const def of manifestDefs) {
    const found = allPaths.filter((p) => def.matcher(p.toLowerCase())).slice(0, 2);
    for (const path of found) {
      matchedManifests.push({ path, eco: def.eco, parser: def.parser });
    }
  }

  await Promise.all(
    matchedManifests.slice(0, 6).map(async (m) => {
      const file = await fetchGitHubFileContent(owner, repoName, m.path, branch);
      if (file.content) {
        manifestsScanned.push(m.path);
        const parsed = m.parser(file.content);
        if (parsed.length > 0) ecosystems.add(m.eco);
        for (const d of parsed) {
          const dk = `${d.ecosystem}:${d.name}:${d.version}`;
          if (!seenDepKey.has(dk)) {
            seenDepKey.add(dk);
            dependencies.push(d);
          }
        }
      }
    })
  );

  // Query OSV.dev batch API then hydrate full advisory details for REAL summary/severity/fix version
  const vulnerabilities: SecurityVulnerability[] = [];
  let osvQueried = false;
  let osvError: string | undefined;

  if (dependencies.length > 0) {
    try {
      const toQuery = dependencies.slice(0, 80);
      const queries = toQuery.map((d) => ({
        version: d.version,
        package: { name: d.name, ecosystem: d.ecosystem },
      }));

      const res = await fetch("https://api.osv.dev/v1/querybatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ queries }),
      });

      if (res.ok) {
        osvQueried = true;
        const json = (await res.json()) as {
          results?: { vulns?: { id: string }[] }[];
        };

        const hits: { dep: ParsedDependency; id: string }[] = [];
        const uniqueVulnIds = new Set<string>();

        (json.results || []).forEach((entry, idx) => {
          const dep = toQuery[idx];
          if (!dep || !entry.vulns?.length) return;
          for (const v of entry.vulns.slice(0, 3)) {
            hits.push({ dep, id: v.id });
            if (uniqueVulnIds.size < 24) uniqueVulnIds.add(v.id);
          }
        });

        // Hydrate full OSV advisory details in parallel
        const detailMap = new Map<string, OsvVulnDetail>();
        await Promise.all(
          Array.from(uniqueVulnIds).map(async (id) => {
            try {
              const dRes = await fetch(`https://api.osv.dev/v1/vulns/${encodeURIComponent(id)}`);
              if (dRes.ok) {
                detailMap.set(id, (await dRes.json()) as OsvVulnDetail);
              }
            } catch {
              // Keep stub if single detail lookup fails
            }
          })
        );

        for (const hit of hits) {
          const full = detailMap.get(hit.id);
          const severity = normalizeSeverity(full);
          const fixedVersion = extractFixedVersion(full, hit.dep.name);
          const summaryText =
            full?.summary ||
            full?.details?.replace(/\s+/g, " ").trim().slice(0, 180) ||
            "Known vulnerability reported in OSV advisory database.";

          vulnerabilities.push({
            id: hit.id,
            packageName: hit.dep.name,
            ecosystem: hit.dep.ecosystem,
            version: hit.dep.version,
            summary: summaryText,
            severity,
            fixedVersion,
            fixCommand: buildFixCommand(hit.dep.ecosystem, hit.dep.name, fixedVersion),
            aliases: full?.aliases?.slice(0, 3) || [],
            url: `https://osv.dev/vulnerability/${encodeURIComponent(hit.id)}`,
          });
        }

        vulnerabilities.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
      } else {
        osvError = `OSV API returned status ${res.status}`;
      }
    } catch (err) {
      osvError =
        err instanceof Error ? err.message : "Failed to query OSV.dev vulnerability database.";
    }
  }

  const severityCounts = {
    critical: vulnerabilities.filter((v) => v.severity === "CRITICAL").length,
    high: vulnerabilities.filter((v) => v.severity === "HIGH").length,
    moderate: vulnerabilities.filter((v) => v.severity === "MODERATE").length,
    low: vulnerabilities.filter((v) => v.severity === "LOW").length,
    advisory: vulnerabilities.filter((v) => v.severity === "ADVISORY").length,
  };

  // Compute Security Score (0–100) & Grade
  const hygienePassed = hygieneChecks.filter((c) => c.passed).length;
  let score = Math.round((hygienePassed / hygieneChecks.length) * 60) + 40;
  score -= severityCounts.critical * 22;
  score -= severityCounts.high * 14;
  score -= severityCounts.moderate * 7;
  score -= severityCounts.low * 3;
  score -= severityCounts.advisory * 4;
  if (committedSecretsFiles.length > 0) score -= 25;
  score = Math.max(0, Math.min(100, score));

  const grade: SecurityScanResult["grade"] =
    score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : score >= 45 ? "D" : "F";

  return {
    repoFullName: detail.repo.full_name,
    ecosystemsScanned: Array.from(ecosystems),
    manifestsScanned,
    dependenciesCount: dependencies.length,
    vulnerabilities,
    severityCounts,
    hygieneChecks,
    score,
    grade,
    osvQueried,
    osvError,
    scannedAt: new Date().toISOString(),
  };
}

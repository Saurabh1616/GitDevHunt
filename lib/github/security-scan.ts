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
  severity: string;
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
  dependenciesCount: number;
  vulnerabilities: SecurityVulnerability[];
  hygieneChecks: SecurityHygieneCheck[];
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
      .slice(0, 40)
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
    const match = /^([a-zA-Z0-9_.-]+)\s*==\s*([a-zA-Z0-9_.-]+)/.exec(clean);
    if (match) {
      deps.push({ name: match[1], version: match[2], ecosystem: "PyPI" });
    }
    if (deps.length >= 35) break;
  }
  return deps;
}

function parseGoMod(content: string): ParsedDependency[] {
  const deps: ParsedDependency[] = [];
  const lines = content.split("\n");
  for (const line of lines) {
    const m = /^\s*([^\s]+\/[^\s]+)\s+(v\d+\.\d+\.\d+[^\s]*)/.exec(line);
    if (m && !line.includes("module ")) {
      deps.push({ name: m[1], version: m[2].replace(/^v/, ""), ecosystem: "Go" });
    }
    if (deps.length >= 30) break;
  }
  return deps;
}

export async function runRepoSecurityScan(
  owner: string,
  repoName: string
): Promise<SecurityScanResult> {
  const detailRes = await fetchGitHubRepoFullDetail(owner, repoName);
  if (detailRes.error || !detailRes.data) {
    throw new Error(detailRes.error || "Unable to fetch repository.");
  }

  const detail = detailRes.data;
  const pathsLower = new Set(detail.tree.map((n) => n.path.toLowerCase()));
  const hasAny = (names: string[]) => names.some((n) => pathsLower.has(n.toLowerCase()));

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
      passed: hasAny([".github/dependabot.yml", ".github/dependabot.yaml", "renovate.json", ".renovaterc"]),
      detail: hasAny([".github/dependabot.yml", ".github/dependabot.yaml", "renovate.json", ".renovaterc"])
        ? "Dependabot or Renovate configured"
        : "No Dependabot/Renovate config detected",
    },
    {
      label: "Deterministic Lockfile",
      passed: hasAny(["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "poetry.lock", "cargo.lock", "go.sum"]),
      detail: hasAny(["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "poetry.lock", "cargo.lock", "go.sum"])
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
  ];

  // Fetch root dependency manifests
  const dependencies: ParsedDependency[] = [];
  const ecosystems = new Set<string>();

  const manifestsToCheck = [
    { path: "package.json", eco: "npm", parser: parsePackageJsonDeps },
    { path: "requirements.txt", eco: "PyPI", parser: parseRequirementsTxt },
    { path: "go.mod", eco: "Go", parser: parseGoMod },
  ];

  await Promise.all(
    manifestsToCheck.map(async (m) => {
      if (!pathsLower.has(m.path)) return;
      const file = await fetchGitHubFileContent(owner, repoName, m.path);
      if (file.content) {
        ecosystems.add(m.eco);
        dependencies.push(...m.parser(file.content));
      }
    })
  );

  // Query OSV.dev batch API for real known CVEs on pinned versions
  const vulnerabilities: SecurityVulnerability[] = [];
  let osvQueried = false;
  let osvError: string | undefined;

  if (dependencies.length > 0) {
    try {
      const queries = dependencies.slice(0, 60).map((d) => ({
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
          results?: {
            vulns?: {
              id: string;
              summary?: string;
              details?: string;
              database_specific?: { severity?: string };
              severity?: { type: string; score: string }[];
            }[];
          }[];
        };

        (json.results || []).forEach((entry, idx) => {
          const dep = dependencies[idx];
          if (!dep || !entry.vulns?.length) return;
          for (const v of entry.vulns.slice(0, 3)) {
            const sev =
              v.database_specific?.severity ||
              v.severity?.[0]?.type ||
              "ADVISORY";
            vulnerabilities.push({
              id: v.id,
              packageName: dep.name,
              ecosystem: dep.ecosystem,
              version: dep.version,
              summary: v.summary || v.details?.slice(0, 140) || "Known vulnerability reported in OSV database.",
              severity: sev,
              url: `https://osv.dev/vulnerability/${encodeURIComponent(v.id)}`,
            });
          }
        });
      } else {
        osvError = `OSV API returned status ${res.status}`;
      }
    } catch (err) {
      osvError = err instanceof Error ? err.message : "Failed to query OSV.dev vulnerability database.";
    }
  }

  return {
    repoFullName: detail.repo.full_name,
    ecosystemsScanned: Array.from(ecosystems),
    dependenciesCount: dependencies.length,
    vulnerabilities,
    hygieneChecks,
    osvQueried,
    osvError,
    scannedAt: new Date().toISOString(),
  };
}

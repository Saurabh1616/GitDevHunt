import { buildGitHubHeaders } from "@/lib/github/trending";
import {
  fetchGitHubFileContent,
  fetchGitHubRepoFullDetail,
} from "@/lib/github/repo-detail";

export interface WorkflowRunInfo {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  html_url: string;
  created_at: string;
  head_branch?: string;
  head_sha?: string;
  event?: string;
  durationSec?: number | null;
}

export interface WorkflowSummary {
  path: string;
  name: string;
  triggers: string[];
  capabilities: string[];
}

export interface QualityAuditResult {
  repoFullName: string;
  testFilesCount: number;
  sourceFilesCount: number;
  testRatioPct: number;
  testFilesSample: string[];
  ciWorkflows: string[];
  workflowSummaries: WorkflowSummary[];
  recentWorkflowRuns: WorkflowRunInfo[];
  ciPassRatePct: number | null;
  avgRunDurationSec: number | null;
  hasCodecovConfig: boolean;
  codecovBadgeDetected: boolean;
  hasCoverageTooling: boolean;
  hasLinterOrTypecheck: boolean;
  detectedTooling: string[];
  detectedFramework: string;
  detectedPort: number | null;
  envVars: string[];
  packageScripts: { name: string; command: string }[];
  hasDockerfile: boolean;
  healthScore: number;
  setupCommands: {
    clone: string;
    ghCli: string;
    install: string | null;
    devOrTest: string | null;
    docker: string | null;
  };
  gitpodUrl: string;
  codespacesUrl: string;
  githubDevUrl: string;
  vscodeDevUrl: string;
  stackblitzUrl: string;
  generatedGitpodYml: string;
  generatedDevcontainerJson: string;
  hasExistingGitpodYml: boolean;
  mvpInsights: {
    entryPoints: string[];
    runSteps: string[];
    coreStack: string[];
  };
}

function parseWorkflowYaml(path: string, content: string): WorkflowSummary {
  const nameMatch = /^name:\s*["']?([^"'\n]+)["']?/m.exec(content);
  const name = nameMatch?.[1]?.trim() || path.split("/").pop() || path;

  const triggers: string[] = [];
  if (/\bpush\b/i.test(content.slice(0, 600))) triggers.push("push");
  if (/\bpull_request\b/i.test(content.slice(0, 600))) triggers.push("PR");
  if (/\bschedule\b/i.test(content.slice(0, 600))) triggers.push("cron");
  if (/\bworkflow_dispatch\b/i.test(content.slice(0, 600))) triggers.push("manual");

  const capabilities: string[] = [];
  const lower = content.toLowerCase();
  if (/(eslint|biome|ruff|flake8|lint)/.test(lower)) capabilities.push("lint");
  if (/(tsc|typecheck|mypy|pyright|check-types)/.test(lower)) capabilities.push("typecheck");
  if (/(vitest|jest|pytest|cargo test|go test|npm test|pnpm test|playwright|cypress)/.test(lower)) capabilities.push("test");
  if (/(codecov|coveralls|coverage|--coverage|lcov)/.test(lower)) capabilities.push("coverage");
  if (/(npm run build|pnpm build|next build|vite build|cargo build|go build|docker\/build)/.test(lower)) capabilities.push("build");
  if (/(deploy|vercel|netlify|pages|publish|release)/.test(lower)) capabilities.push("deploy");
  if (/(codeql|snyk|trivy|audit|dependabot|bandit)/.test(lower)) capabilities.push("security");

  return { path, name, triggers, capabilities };
}

function parseEnvExampleVars(content: string): string[] {
  const vars: string[] = [];
  for (const line of content.split("\n")) {
    const clean = line.trim();
    if (!clean || clean.startsWith("#")) continue;
    const m = /^([A-Z_][A-Z0-9_]*)\s*=/.exec(clean);
    if (m && !vars.includes(m[1])) vars.push(m[1]);
    if (vars.length >= 24) break;
  }
  return vars;
}

export async function runQualityAndDevWorkbenchAudit(
  owner: string,
  repoName: string
): Promise<QualityAuditResult> {
  const detailRes = await fetchGitHubRepoFullDetail(owner, repoName);
  if (detailRes.error || !detailRes.data) {
    throw new Error(detailRes.error || "Unable to fetch repository.");
  }

  const detail = detailRes.data;
  const branch = detail.repo.default_branch || "HEAD";
  const blobs = detail.tree.filter((n) => n.type === "blob");
  const paths = blobs.map((n) => n.path);
  const pathsLower = paths.map((p) => p.toLowerCase());

  const isTestPath = (p: string) =>
    /(^|\/)(tests?|__tests__|spec|specs|e2e)\//i.test(p) ||
    /\.(test|spec)\.[a-z0-9]+$/i.test(p) ||
    /_test\.(go|py|rs)$/i.test(p) ||
    /^test_.*\.py$/i.test(p.split("/").pop() || "");

  const isSourcePath = (p: string) =>
    /\.(ts|tsx|js|jsx|py|rs|go|java|cpp|c|cs|rb|php|swift|kt|vue|svelte)$/i.test(p) &&
    !isTestPath(p) &&
    !/\.d\.ts$/i.test(p) &&
    !/(^|\/)(node_modules|\.next|dist|build|public|coverage)\//i.test(p);

  const testFiles = paths.filter(isTestPath);
  const sourceFiles = paths.filter(isSourcePath);
  const testRatioPct =
    sourceFiles.length > 0
      ? Math.min(100, Math.round((testFiles.length / sourceFiles.length) * 100))
      : 0;

  const ciWorkflows = paths.filter((p) =>
    /^\.github\/workflows\/.+\.(yml|yaml)$/i.test(p)
  );

  const hasCodecovConfig = pathsLower.some(
    (p) => p === "codecov.yml" || p === ".codecov.yml" || p === ".github/codecov.yml"
  );
  const codecovBadgeDetected = Boolean(
    detail.readme && /(codecov\.io|coveralls\.io)/i.test(detail.readme)
  );

  const hasDockerfile = pathsLower.some(
    (p) => p === "dockerfile" || p.endsWith("/dockerfile")
  );

  const detectedTooling: string[] = [];
  const checks: [string, RegExp][] = [
    ["Vitest", /vitest\.config/],
    ["Jest", /jest\.config/],
    ["Playwright", /playwright\.config/],
    ["Cypress", /cypress\.config/],
    ["Pytest", /(pytest\.ini|conftest\.py)/],
    ["ESLint", /eslint(\.config|\w*\.json|\.js)/],
    ["Biome", /biome\.json/],
    ["Prettier", /prettier/],
    ["TypeScript", /tsconfig\.json/],
    ["Docker", /(dockerfile|docker-compose\.yml|compose\.yaml)/],
    ["GitHub Actions", /\.github\/workflows\//],
  ];
  for (const [label, regex] of checks) {
    if (pathsLower.some((p) => regex.test(p))) {
      detectedTooling.push(label);
    }
  }

  // Parallel fetches: workflow YAMLs, .env.example, package.json, and Actions runs
  const envExamplePath = paths.find((p) =>
    /(^|\/)\.env\.(example|sample|template)$/i.test(p)
  );

  const [runsRes, pkgRes, envRes, workflowContents] = await Promise.all([
    fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
        repoName
      )}/actions/runs?per_page=15`,
      { headers: buildGitHubHeaders(), next: { revalidate: 300 } }
    ).catch(() => null),
    pathsLower.includes("package.json")
      ? fetchGitHubFileContent(owner, repoName, "package.json", branch)
      : Promise.resolve({ content: undefined }),
    envExamplePath
      ? fetchGitHubFileContent(owner, repoName, envExamplePath, branch)
      : Promise.resolve({ content: undefined }),
    Promise.all(
      ciWorkflows.slice(0, 6).map(async (wfPath) => {
        const file = await fetchGitHubFileContent(owner, repoName, wfPath, branch);
        return file.content ? parseWorkflowYaml(wfPath, file.content) : null;
      })
    ),
  ]);

  const workflowSummaries = workflowContents.filter((x): x is WorkflowSummary => Boolean(x));

  // Actions run history & real pass rate
  let recentWorkflowRuns: WorkflowRunInfo[] = [];
  if (runsRes && runsRes.ok) {
    try {
      const runsJson = (await runsRes.json()) as {
        workflow_runs?: {
          id: number;
          name: string;
          status: string;
          conclusion: string | null;
          html_url: string;
          created_at: string;
          updated_at?: string;
          run_started_at?: string;
          head_branch?: string;
          head_sha?: string;
          event?: string;
        }[];
      };
      recentWorkflowRuns = (runsJson.workflow_runs || []).map((r) => {
        let durationSec: number | null = null;
        if (r.run_started_at && r.updated_at && r.status === "completed") {
          const diff = (new Date(r.updated_at).getTime() - new Date(r.run_started_at).getTime()) / 1000;
          if (Number.isFinite(diff) && diff >= 0 && diff < 7200) {
            durationSec = Math.round(diff);
          }
        }
        return {
          id: r.id,
          name: r.name,
          status: r.status,
          conclusion: r.conclusion,
          html_url: r.html_url,
          created_at: r.created_at,
          head_branch: r.head_branch,
          head_sha: r.head_sha?.slice(0, 7),
          event: r.event,
          durationSec,
        };
      });
    } catch {
      // Ignore Actions JSON parse issue
    }
  }

  const completedRuns = recentWorkflowRuns.filter((r) => r.conclusion && r.conclusion !== "skipped" && r.conclusion !== "cancelled");
  const ciPassRatePct =
    completedRuns.length > 0
      ? Math.round(
          (completedRuns.filter((r) => r.conclusion === "success").length / completedRuns.length) *
            100
        )
      : null;

  const timedRuns = recentWorkflowRuns.filter((r) => typeof r.durationSec === "number");
  const avgRunDurationSec =
    timedRuns.length > 0
      ? Math.round(timedRuns.reduce((sum, r) => sum + (r.durationSec || 0), 0) / timedRuns.length)
      : null;

  const envVars = envRes.content ? parseEnvExampleVars(envRes.content) : [];

  // Inspect package.json or Python/Rust/Go manifests for real framework, port, scripts & commands
  let installCmd: string | null = null;
  let devOrTestCmd: string | null = null;
  let detectedFramework = detail.repo.language || "Generic";
  let detectedPort: number | null = null;
  let hasCoverageTooling =
    hasCodecovConfig ||
    codecovBadgeDetected ||
    pathsLower.some((p) => /(\.coveragerc|coveragerc|codecov\.yml|lcov\.info)/i.test(p)) ||
    workflowSummaries.some((w) => w.capabilities.includes("coverage"));

  const packageScripts: { name: string; command: string }[] = [];
  const runSteps: string[] = [`git clone ${detail.repo.html_url}.git && cd ${detail.repo.name}`];

  if (pathsLower.includes("package.json")) {
    const usePnpm = pathsLower.includes("pnpm-lock.yaml");
    const useYarn = pathsLower.includes("yarn.lock");
    const useBun = pathsLower.includes("bun.lockb") || pathsLower.includes("bun.lock");
    const pm = useBun ? "bun" : usePnpm ? "pnpm" : useYarn ? "yarn" : "npm";
    installCmd = `${pm} install`;
    runSteps.push(installCmd);

    if (pkgRes.content) {
      try {
        const parsed = JSON.parse(pkgRes.content) as {
          scripts?: Record<string, string>;
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
        };
        const scripts = parsed.scripts || {};
        const allDeps = { ...(parsed.dependencies || {}), ...(parsed.devDependencies || {}) };

        for (const [k, v] of Object.entries(scripts).slice(0, 10)) {
          packageScripts.push({ name: k, command: String(v) });
        }

        if (allDeps.next) {
          detectedFramework = "Next.js";
          detectedPort = 3000;
        } else if (allDeps.nuxt) {
          detectedFramework = "Nuxt";
          detectedPort = 3000;
        } else if (allDeps.astro) {
          detectedFramework = "Astro";
          detectedPort = 4321;
        } else if (allDeps.vite || allDeps["@vitejs/plugin-react"]) {
          detectedFramework = "Vite";
          detectedPort = 5173;
        } else if (allDeps.express || allDeps.fastify || allDeps.hono) {
          detectedFramework = allDeps.hono ? "Hono" : allDeps.fastify ? "Fastify" : "Express";
          detectedPort = 3000;
        } else if (allDeps.react) {
          detectedFramework = "React";
          detectedPort = 3000;
        }

        if (
          Object.values(scripts).some((s) => /(--coverage|c8|nyc|istanbul|vitest.*coverage)/i.test(String(s))) ||
          allDeps.c8 ||
          allDeps.nyc ||
          allDeps["@vitest/coverage-v8"]
        ) {
          hasCoverageTooling = true;
        }

        const primary = scripts.dev
          ? `${pm} run dev`
          : scripts.start
          ? `${pm} start`
          : scripts.test
          ? `${pm} test`
          : null;
        devOrTestCmd = primary;
        if (primary) runSteps.push(primary);
      } catch {
        // Ignore malformed package.json
      }
    }
  } else if (pathsLower.includes("requirements.txt") || pathsLower.includes("pyproject.toml")) {
    const isFastApi = (detail.readme || "").toLowerCase().includes("fastapi");
    const isFlask = (detail.readme || "").toLowerCase().includes("flask");
    const isDjango = pathsLower.includes("manage.py");
    detectedFramework = isDjango ? "Django" : isFastApi ? "FastAPI" : isFlask ? "Flask" : "Python";
    detectedPort = isDjango || isFastApi ? 8000 : isFlask ? 5000 : null;
    installCmd = pathsLower.includes("pyproject.toml")
      ? "pip install -e ."
      : "pip install -r requirements.txt";
    devOrTestCmd = isDjango
      ? "python manage.py runserver"
      : isFastApi
      ? "uvicorn main:app --reload"
      : testFiles.length > 0
      ? "pytest"
      : "python main.py";
    runSteps.push(installCmd, devOrTestCmd);
  } else if (pathsLower.includes("cargo.toml")) {
    detectedFramework = "Rust";
    installCmd = "cargo build";
    devOrTestCmd = "cargo test";
    runSteps.push(installCmd, "cargo run");
  } else if (pathsLower.includes("go.mod")) {
    detectedFramework = "Go";
    detectedPort = 8080;
    installCmd = "go mod download";
    devOrTestCmd = "go test ./...";
    runSteps.push(installCmd, "go run .");
  }

  const dockerCmd = hasDockerfile
    ? `docker build -t ${detail.repo.name.toLowerCase()} . && docker run --rm${
        detectedPort ? ` -p ${detectedPort}:${detectedPort}` : ""
      } ${detail.repo.name.toLowerCase()}`
    : null;

  const hasExistingGitpodYml = pathsLower.includes(".gitpod.yml");
  const portBlock = detectedPort
    ? `ports:\n  - port: ${detectedPort}\n    onOpen: open-preview\n`
    : "";
  const generatedGitpodYml = `# Tailored Gitpod config for ${detail.repo.full_name} (${detectedFramework})
tasks:
  - name: Setup & Start
    init: ${installCmd || "echo 'Ready'"}
    command: ${devOrTestCmd || "ls -la"}
${portBlock}`;

  const devcontainerImage =
    detectedFramework === "Python" || detectedFramework === "FastAPI" || detectedFramework === "Django" || detectedFramework === "Flask"
      ? "mcr.microsoft.com/devcontainers/python:3.12"
      : detectedFramework === "Go"
      ? "mcr.microsoft.com/devcontainers/go:1.22"
      : detectedFramework === "Rust"
      ? "mcr.microsoft.com/devcontainers/rust:latest"
      : "mcr.microsoft.com/devcontainers/javascript-node:22";

  const generatedDevcontainerJson = JSON.stringify(
    {
      name: detail.repo.name,
      image: devcontainerImage,
      postCreateCommand: installCmd || undefined,
      forwardPorts: detectedPort ? [detectedPort] : [],
      customizations: {
        vscode: {
          extensions: ["esbenp.prettier-vscode", "dbaeumer.vscode-eslint"],
        },
      },
    },
    null,
    2
  );

  const entryPoints = paths
    .filter(
      (p) =>
        /^(src\/)?(app\/page|app\/layout|index|main|app|server|cli|cmd\/.*main)\./i.test(p) ||
        ["package.json", "pyproject.toml", "Cargo.toml", "go.mod", "README.md", "Dockerfile"].includes(p)
    )
    .slice(0, 10);

  const hasLinterOrTypecheck = detectedTooling.some((t) =>
    ["ESLint", "Biome", "TypeScript"].includes(t)
  );

  // Quality & CI health score (0-100)
  let healthScore = 0;
  if (testFiles.length > 0) healthScore += Math.min(30, 15 + Math.round(testRatioPct * 0.5));
  if (ciWorkflows.length > 0) healthScore += 20;
  if (ciPassRatePct !== null) healthScore += Math.round((ciPassRatePct / 100) * 20);
  if (hasLinterOrTypecheck) healthScore += 15;
  if (hasCoverageTooling) healthScore += 15;
  healthScore = Math.min(100, healthScore);

  return {
    repoFullName: detail.repo.full_name,
    testFilesCount: testFiles.length,
    sourceFilesCount: sourceFiles.length,
    testRatioPct,
    testFilesSample: testFiles.slice(0, 12),
    ciWorkflows,
    workflowSummaries,
    recentWorkflowRuns: recentWorkflowRuns.slice(0, 10),
    ciPassRatePct,
    avgRunDurationSec,
    hasCodecovConfig,
    codecovBadgeDetected,
    hasCoverageTooling,
    hasLinterOrTypecheck,
    detectedTooling,
    detectedFramework,
    detectedPort,
    envVars,
    packageScripts,
    hasDockerfile,
    healthScore,
    setupCommands: {
      clone: `git clone ${detail.repo.html_url}.git`,
      ghCli: `gh repo clone ${detail.repo.full_name}`,
      install: installCmd,
      devOrTest: devOrTestCmd,
      docker: dockerCmd,
    },
    gitpodUrl: `https://gitpod.io/#${detail.repo.html_url}`,
    codespacesUrl: `https://github.com/codespaces/new?hide_repo_select=true&repo=${detail.repo.id}&ref=${encodeURIComponent(
      branch
    )}`,
    githubDevUrl: `https://github.dev/${detail.repo.full_name}`,
    vscodeDevUrl: `https://vscode.dev/github/${detail.repo.full_name}`,
    stackblitzUrl: `https://stackblitz.com/github/${detail.repo.full_name}`,
    generatedGitpodYml,
    generatedDevcontainerJson,
    hasExistingGitpodYml,
    mvpInsights: {
      entryPoints,
      runSteps,
      coreStack: [detectedFramework, ...Object.keys(detail.languages).slice(0, 3), ...detectedTooling]
        .filter((v, i, arr) => v && arr.indexOf(v) === i)
        .slice(0, 8),
    },
  };
}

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
}

export interface QualityAuditResult {
  repoFullName: string;
  testFilesCount: number;
  sourceFilesCount: number;
  testRatioPct: number;
  testFilesSample: string[];
  ciWorkflows: string[];
  recentWorkflowRuns: WorkflowRunInfo[];
  hasCodecovConfig: boolean;
  codecovBadgeDetected: boolean;
  hasLinterOrTypecheck: boolean;
  detectedTooling: string[];
  setupCommands: {
    clone: string;
    ghCli: string;
    install: string | null;
    devOrTest: string | null;
  };
  gitpodUrl: string;
  codespacesUrl: string;
  githubDevUrl: string;
  stackblitzUrl: string;
  generatedGitpodYml: string;
  hasExistingGitpodYml: boolean;
  mvpInsights: {
    entryPoints: string[];
    runSteps: string[];
    coreStack: string[];
  };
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
  const blobs = detail.tree.filter((n) => n.type === "blob");
  const paths = blobs.map((n) => n.path);
  const pathsLower = paths.map((p) => p.toLowerCase());

  const isTestPath = (p: string) =>
    /(^|\/)(tests?|__tests__|spec|specs|e2e)\//i.test(p) ||
    /\.(test|spec)\.[a-z0-9]+$/i.test(p) ||
    /_test\.(go|py|rs)$/i.test(p) ||
    /^test_.*\.py$/i.test(p.split("/").pop() || "");

  const isSourcePath = (p: string) =>
    /\.(ts|tsx|js|jsx|py|rs|go|java|cpp|c|cs|rb|php|swift|kt)$/i.test(p) &&
    !isTestPath(p);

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
    detail.readme && /codecov\.io/i.test(detail.readme)
  );

  const detectedTooling: string[] = [];
  const checks: [string, RegExp][] = [
    ["Vitest", /vitest\.config/],
    ["Jest", /jest\.config/],
    ["Playwright", /playwright\.config/],
    ["Pytest", /(pytest\.ini|conftest\.py)/],
    ["ESLint", /eslint(\.config|\w*\.json|\.js)/],
    ["Biome", /biome\.json/],
    ["TypeScript", /tsconfig\.json/],
    ["Docker", /dockerfile/],
    ["GitHub Actions", /\.github\/workflows\//],
  ];
  for (const [label, regex] of checks) {
    if (pathsLower.some((p) => regex.test(p))) {
      detectedTooling.push(label);
    }
  }

  // Fetch recent GitHub Actions runs (public endpoint)
  let recentWorkflowRuns: WorkflowRunInfo[] = [];
  try {
    const runsRes = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
        repoName
      )}/actions/runs?per_page=5`,
      { headers: buildGitHubHeaders(), next: { revalidate: 300 } }
    );
    if (runsRes.ok) {
      const runsJson = (await runsRes.json()) as {
        workflow_runs?: {
          id: number;
          name: string;
          status: string;
          conclusion: string | null;
          html_url: string;
          created_at: string;
        }[];
      };
      recentWorkflowRuns = (runsJson.workflow_runs || []).map((r) => ({
        id: r.id,
        name: r.name,
        status: r.status,
        conclusion: r.conclusion,
        html_url: r.html_url,
        created_at: r.created_at,
      }));
    }
  } catch {
    // Ignore Actions fetch failure
  }

  // Inspect package.json or Python/Rust/Go manifests for real setup & GitMVP commands
  let installCmd: string | null = null;
  let devOrTestCmd: string | null = null;
  const runSteps: string[] = [`git clone ${detail.repo.html_url}.git && cd ${detail.repo.name}`];

  if (pathsLower.includes("package.json")) {
    const pkg = await fetchGitHubFileContent(owner, repoName, "package.json");
    const usePnpm = pathsLower.includes("pnpm-lock.yaml");
    const useBun = pathsLower.includes("bun.lockb");
    const pm = useBun ? "bun" : usePnpm ? "pnpm" : "npm";
    installCmd = `${pm} install`;
    runSteps.push(installCmd);

    if (pkg.content) {
      try {
        const parsed = JSON.parse(pkg.content) as { scripts?: Record<string, string> };
        const scripts = parsed.scripts || {};
        const primary = scripts.dev
          ? `${pm} run dev`
          : scripts.start
          ? `${pm} start`
          : scripts.test
          ? `${pm} test`
          : null;
        devOrTestCmd = primary;
        if (primary) runSteps.push(primary);
      } catch {}
    }
  } else if (pathsLower.includes("requirements.txt") || pathsLower.includes("pyproject.toml")) {
    installCmd = pathsLower.includes("pyproject.toml")
      ? "pip install -e ."
      : "pip install -r requirements.txt";
    devOrTestCmd = testFiles.length > 0 ? "pytest" : "python main.py";
    runSteps.push(installCmd, devOrTestCmd);
  } else if (pathsLower.includes("cargo.toml")) {
    installCmd = "cargo build";
    devOrTestCmd = "cargo test";
    runSteps.push(installCmd, "cargo run");
  } else if (pathsLower.includes("go.mod")) {
    installCmd = "go mod download";
    devOrTestCmd = "go test ./...";
    runSteps.push(installCmd, "go run .");
  }

  const hasExistingGitpodYml = pathsLower.includes(".gitpod.yml");
  const generatedGitpodYml = `# Auto-generated Gitpod config for ${detail.repo.full_name}
tasks:
  - name: Setup & Start
    init: ${installCmd || "echo 'Ready'"}
    command: ${devOrTestCmd || "ls -la"}
ports:
  - port: 3000
    onOpen: open-preview
`;

  const entryPoints = paths
    .filter((p) =>
      /^(src\/(index|main|app)|app\/page|main|index|cli|cmd\/.*main)\./i.test(p) ||
      ["package.json", "pyproject.toml", "Cargo.toml", "go.mod", "README.md"].includes(p)
    )
    .slice(0, 8);

  return {
    repoFullName: detail.repo.full_name,
    testFilesCount: testFiles.length,
    sourceFilesCount: sourceFiles.length,
    testRatioPct,
    testFilesSample: testFiles.slice(0, 12),
    ciWorkflows,
    recentWorkflowRuns,
    hasCodecovConfig,
    codecovBadgeDetected,
    hasLinterOrTypecheck: detectedTooling.some((t) =>
      ["ESLint", "Biome", "TypeScript"].includes(t)
    ),
    detectedTooling,
    setupCommands: {
      clone: `git clone ${detail.repo.html_url}.git`,
      ghCli: `gh repo clone ${detail.repo.full_name}`,
      install: installCmd,
      devOrTest: devOrTestCmd,
    },
    gitpodUrl: `https://gitpod.io/#${detail.repo.html_url}`,
    codespacesUrl: `https://github.com/codespaces/new?hide_repo_select=true&repo=${detail.repo.id}`,
    githubDevUrl: `https://github.dev/${detail.repo.full_name}`,
    stackblitzUrl: `https://stackblitz.com/github/${detail.repo.full_name}`,
    generatedGitpodYml,
    hasExistingGitpodYml,
    mvpInsights: {
      entryPoints,
      runSteps,
      coreStack: [...Object.keys(detail.languages).slice(0, 4), ...detectedTooling].slice(0, 8),
    },
  };
}

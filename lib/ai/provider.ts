import type { RepoAISummary } from "@/types/database";

type ProviderName = "gemini" | "openai" | "groq" | "openrouter";

interface AIConfig {
  provider: ProviderName;
  apiKey: string;
  model: string;
}

export function getAIConfig(): AIConfig | null {
  const rawProvider = (process.env.AI_PROVIDER || "").toLowerCase() as ProviderName | "";

  const candidates: { provider: ProviderName; key?: string; defaultModel: string }[] = [
    {
      provider: "gemini",
      key:
        process.env.AI_PROVIDER === "gemini"
          ? process.env.AI_API_KEY || process.env.GEMINI_API_KEY
          : process.env.GEMINI_API_KEY,
      defaultModel: "gemini-2.5-flash",
    },
    {
      provider: "groq",
      key:
        process.env.AI_PROVIDER === "groq"
          ? process.env.AI_API_KEY || process.env.GROQ_API_KEY
          : process.env.GROQ_API_KEY,
      defaultModel: "llama-3.3-70b-versatile",
    },
    {
      provider: "openrouter",
      key:
        process.env.AI_PROVIDER === "openrouter"
          ? process.env.AI_API_KEY || process.env.OPENROUTER_API_KEY
          : process.env.OPENROUTER_API_KEY,
      defaultModel: "google/gemini-2.5-flash",
    },
    {
      provider: "openai",
      key:
        process.env.AI_PROVIDER === "openai"
          ? process.env.AI_API_KEY || process.env.OPENAI_API_KEY
          : process.env.OPENAI_API_KEY,
      defaultModel: "gpt-4o-mini",
    },
  ];

  if (rawProvider && process.env.AI_API_KEY) {
    const match = candidates.find((c) => c.provider === rawProvider);
    if (match) {
      return {
        provider: match.provider,
        apiKey: process.env.AI_API_KEY,
        model: process.env.AI_MODEL || match.defaultModel,
      };
    }
  }

  for (const c of candidates) {
    if (c.key && c.key.trim().length > 5) {
      return {
        provider: c.provider,
        apiKey: c.key.trim(),
        model: process.env.AI_MODEL || c.defaultModel,
      };
    }
  }

  return null;
}

function parseJsonLoose<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      try {
        return JSON.parse(fenced[1].trim()) as T;
      } catch {
        return null;
      }
    }
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function callAIJson<T>(
  systemPrompt: string,
  userPrompt: string
): Promise<{ data: T; provider: string } | null> {
  const cfg = getAIConfig();
  if (!cfg) return null;

  try {
    if (cfg.provider === "gemini") {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        cfg.model
      )}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `${systemPrompt}\n\n${userPrompt}\n\nRespond with valid JSON only, no markdown fences.`,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.35,
            responseMimeType: "application/json",
          },
        }),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) return null;
      const parsed = parseJsonLoose<T>(text);
      return parsed ? { data: parsed, provider: `Gemini (${cfg.model})` } : null;
    }

    const baseUrls: Record<Exclude<ProviderName, "gemini">, string> = {
      openai: "https://api.openai.com/v1/chat/completions",
      groq: "https://api.groq.com/openai/v1/chat/completions",
      openrouter: "https://openrouter.ai/api/v1/chat/completions",
    };

    const res = await fetch(baseUrls[cfg.provider], {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.35,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = json.choices?.[0]?.message?.content;
    if (!text) return null;
    const parsed = parseJsonLoose<T>(text);
    return parsed ? { data: parsed, provider: `${cfg.provider} (${cfg.model})` } : null;
  } catch {
    return null;
  }
}

export interface RepoSummaryInput {
  full_name: string;
  description: string | null;
  language: string | null;
  languages: string[];
  topics: string[];
  stars: number;
  forks: number;
  topPaths: string[];
  readmeExcerpt: string;
}

function cleanMarkdownLine(line: string): string {
  return line
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseReadmeSections(readme: string): {
  intro: string[];
  bullets: string[];
  headings: string[];
  installCmds: string[];
} {
  const lines = readme.split("\n");
  const intro: string[] = [];
  const bullets: string[] = [];
  const headings: string[] = [];
  const installCmds: string[] = [];

  let inCode = false;
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (trimmed.startsWith("```")) {
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      if (/^(npm|pnpm|yarn|bun|pip|uv|cargo|go|docker|git)\s+/i.test(trimmed) && installCmds.length < 4) {
        installCmds.push(trimmed.slice(0, 90));
      }
      continue;
    }
    if (!trimmed || trimmed.startsWith("![") || trimmed.startsWith("[![") || trimmed.startsWith("<")) {
      continue;
    }
    if (/^#{1,3}\s+/.test(trimmed)) {
      const h = cleanMarkdownLine(trimmed.replace(/^#{1,3}\s+/, ""));
      if (h && h.length < 60 && headings.length < 8) headings.push(h);
      continue;
    }
    if (/^[-*+]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const b = cleanMarkdownLine(trimmed.replace(/^([-*+]|\d+\.)\s+/, ""));
      if (b.length > 18 && b.length < 180 && bullets.length < 6) {
        bullets.push(b);
      }
      continue;
    }
    const clean = cleanMarkdownLine(trimmed);
    if (clean.length > 32 && intro.length < 3) {
      intro.push(clean);
    }
  }

  return { intro, bullets, headings, installCmds };
}

export async function generateRepoSummary(input: RepoSummaryInput): Promise<RepoAISummary> {
  const systemPrompt =
    "You are an elite software architect helping developers quickly understand viral and helpful GitHub repositories. Return strictly valid JSON.";

  const userPrompt = `Analyze this GitHub repository and return JSON with exact keys:
- simpleExplanation (string, 2 crisp sentences)
- whyViralOrHelpful (string, explain why developers star/use this repo)
- problemItSolves (string)
- targetAudience (string)
- keyFeatures (string[], 4-5 concrete items derived from README/structure)
- architectureOverview (string, how the folders/routes/stack fit together)
- gettingStartedTips (string[], 3 practical steps/files to inspect first)
- beginnerExplanation (string, friendly "Explain Like I'm a Beginner" explanation with an everyday analogy)

Repository: ${input.full_name}
Description: ${input.description || "N/A"}
Primary Language: ${input.language || "Mixed"}
All Languages: ${input.languages.join(", ") || "N/A"}
Topics: ${input.topics.join(", ") || "None"}
Stars: ${input.stars} | Forks: ${input.forks}
Top Repo Paths: ${input.topPaths.slice(0, 30).join(", ")}
README Excerpt:
${input.readmeExcerpt.slice(0, 3000)}`;

  const aiRes = await callAIJson<
    Omit<RepoAISummary, "generatedBy" | "provider" | "generatedAt">
  >(systemPrompt, userPrompt);

  if (aiRes) {
    return {
      ...aiRes.data,
      generatedBy: "ai",
      provider: aiRes.provider,
      generatedAt: new Date().toISOString(),
    };
  }

  // Real README & structure-parsed brief (no generic boilerplate)
  const parsed = parseReadmeSections(input.readmeExcerpt || "");
  const langLabel = input.languages.slice(0, 3).join(", ") || input.language || "multi-language";
  const topDirs = Array.from(
    new Set(
      input.topPaths
        .map((p) => (p.includes("/") ? p.split("/").slice(0, p.startsWith("src/") ? 2 : 1).join("/") : ""))
        .filter((d) => d && !d.startsWith(".next") && d !== "public")
    )
  ).slice(0, 6);

  const rootManifests = input.topPaths
    .filter((p) => !p.includes("/") && /(package\.json|pyproject\.toml|cargo\.toml|go\.mod|dockerfile|readme\.md|\.env\.example)/i.test(p))
    .slice(0, 5);

  const routes = input.topPaths
    .filter((p) => /\/(page|route)\.(tsx?|jsx?)$/.test(p) || /^(src\/)?app\/(page|route)\.(tsx?|jsx?)$/.test(p))
    .slice(0, 5);

  const desc = input.description || parsed.intro[0] || `${input.full_name} is an open-source ${langLabel} project.`;

  const keyFeatures =
    parsed.bullets.length >= 2
      ? parsed.bullets.slice(0, 5)
      : parsed.headings.length >= 2
      ? parsed.headings.slice(0, 5).map((h) => `Covers ${h} (from README)`)
      : [
          `Built with ${langLabel}${routes.length ? ` (${routes.length}+ app/API routes indexed)` : ""}`,
          `Core modules organized across ${topDirs.join(", ") || "repository root"}`,
          ...(input.topics.length ? [`Focused on ${input.topics.slice(0, 4).join(", ")}`] : []),
          ...(parsed.intro[0] ? [parsed.intro[0].slice(0, 140)] : []),
        ].slice(0, 5);

  const gettingStartedTips: string[] = [];
  if (parsed.installCmds.length > 0) {
    gettingStartedTips.push(`Run: ${parsed.installCmds[0]}`);
  }
  if (rootManifests.length > 0) {
    gettingStartedTips.push(`Inspect root config files first: ${rootManifests.join(", ")}`);
  }
  if (routes.length > 0) {
    gettingStartedTips.push(`Trace entry routes directly: ${routes.slice(0, 3).join(", ")}`);
  }
  gettingStartedTips.push("Switch to GitDiagram to hover nodes and trace live import/API dependencies.");

  const summaryText = parsed.intro[0]
    ? `${desc} ${parsed.intro[0] !== desc ? parsed.intro[0] : ""}`.trim().slice(0, 320)
    : `${input.full_name} is built with ${langLabel}. ${desc}`;

  return {
    simpleExplanation: summaryText,
    whyViralOrHelpful: `At ${input.stars.toLocaleString()} stars and ${input.forks.toLocaleString()} forks, ${input.full_name} stands out for providing a focused, readable ${langLabel} codebase${input.topics.length ? ` around ${input.topics.slice(0, 3).join(", ")}` : ""}${routes.length ? ` with clear route boundaries` : ""}.`,
    problemItSolves: parsed.intro[1] || desc,
    targetAudience: `Developers and teams building with ${langLabel}${input.topics.length ? ` (${input.topics.slice(0, 3).join(", ")})` : ""}.`,
    keyFeatures,
    architectureOverview: `Source is organized into ${topDirs.join(", ") || "root modules"}${routes.length ? `, exposing entry points at ${routes.slice(0, 4).join(", ")}` : ""} written in ${langLabel}.`,
    gettingStartedTips: gettingStartedTips.slice(0, 4),
    beginnerExplanation: `${input.full_name} works like a pre-organized ${langLabel} project: ${desc}${topDirs.length ? ` The main parts live in ${topDirs.slice(0, 3).join(", ")},` : ""} so you can open the GitDiagram tab to see how each file connects before reading the code.`,
    generatedBy: "metadata-fallback",
    generatedAt: new Date().toISOString(),
  };
}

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
      defaultModel: "gemini-2.0-flash",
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
      defaultModel: "google/gemini-2.0-flash-exp:free",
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
            temperature: 0.4,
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
      return { data: JSON.parse(text) as T, provider: `Gemini (${cfg.model})` };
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
        temperature: 0.4,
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
    return { data: JSON.parse(text) as T, provider: `${cfg.provider} (${cfg.model})` };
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

export async function generateRepoSummary(input: RepoSummaryInput): Promise<RepoAISummary> {
  const systemPrompt =
    "You are an elite software architect helping developers quickly understand viral and helpful GitHub repositories. Return strictly valid JSON.";

  const userPrompt = `Analyze this GitHub repository and return JSON with exact keys:
- simpleExplanation (string, 2 crisp sentences)
- whyViralOrHelpful (string, explain why developers star/use this repo)
- problemItSolves (string)
- targetAudience (string)
- keyFeatures (string[], 4-5 items derived from description/README/structure)
- architectureOverview (string, how the folders/stack fit together)
- gettingStartedTips (string[], 3 practical steps/files to inspect first)
- beginnerExplanation (string, friendly "Explain Like I'm a Beginner" explanation with an everyday analogy)

Repository: ${input.full_name}
Description: ${input.description || "N/A"}
Primary Language: ${input.language || "Mixed"}
All Languages: ${input.languages.join(", ") || "N/A"}
Topics: ${input.topics.join(", ") || "None"}
Stars: ${input.stars} | Forks: ${input.forks}
Top Repo Paths: ${input.topPaths.slice(0, 25).join(", ")}
README Excerpt:
${input.readmeExcerpt.slice(0, 2500)}`;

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

  // Deterministic metadata & README/tree fallback
  const langLabel = input.languages.slice(0, 3).join(", ") || input.language || "multi-language";
  const topicLabel = input.topics.slice(0, 5).join(", ") || "software engineering";
  const desc = input.description || `${input.full_name} is an open-source repository on GitHub.`;

  const readmeLines = input.readmeExcerpt
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && !l.startsWith("![") && !l.startsWith("<") && l.length > 25)
    .slice(0, 4);

  return {
    simpleExplanation: `${input.full_name} is built with ${langLabel}. ${desc}`,
    whyViralOrHelpful: `With ${input.stars.toLocaleString()} stars and ${input.forks.toLocaleString()} forks, developers rely on it for ${topicLabel} workflows because it packages a focused open-source solution ready to inspect or fork.`,
    problemItSolves: `Reduces boilerplate and engineering overhead in ${topicLabel} by giving developers a tested, inspectable implementation.`,
    targetAudience: `Developers, indie builders, and engineering teams working with ${langLabel} (${topicLabel}).`,
    keyFeatures:
      readmeLines.length >= 2
        ? readmeLines
        : [
            `Primary implementation in ${langLabel}`,
            `Organized across ${input.topPaths.slice(0, 4).join(", ") || "repository modules"}`,
            `Tagged under ${topicLabel}`,
            "Open-source repository ready to clone, fork, or explore via GitDiagram",
          ],
    architectureOverview: `Top-level structure spans ${input.topPaths.slice(0, 8).join(", ") || "root files"} written primarily in ${langLabel}. Inspect the interactive GitDiagram below to trace module boundaries and data flow.`,
    gettingStartedTips: [
      `Read README.md and check manifest files in the root (${input.topPaths.filter((p) => !p.includes("/")).slice(0, 4).join(", ") || "root"})`,
      "Use the interactive GitDiagram below to locate entry points and core modules",
      `Clone the repo or browse the file tree for ${input.language || "source"} entry files`,
    ],
    beginnerExplanation: `Imagine ${input.full_name} as a well-organized toolbox built with ${langLabel}: ${desc} Instead of writing every piece from scratch, developers use its ready-made building blocks to ship faster.`,
    generatedBy: "metadata-fallback",
    generatedAt: new Date().toISOString(),
  };
}

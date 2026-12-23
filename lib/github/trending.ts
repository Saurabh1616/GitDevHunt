import type { GitHubRepo } from "@/types/database";

export type RepoPreset =
  | "viral"
  | "rising"
  | "devtools"
  | "ai"
  | "hidden-gems"
  | "learning";

export interface GitHubTrendingOptions {
  preset?: RepoPreset;
  language?: string;
  topic?: string;
  period?: "daily" | "weekly" | "monthly" | "all";
  sort?: "stars" | "updated" | "forks";
  query?: string;
  perPage?: number;
  fresh?: boolean;
}

export interface GitHubTrendingResponse {
  repos: GitHubRepo[];
  totalCount: number;
  syncedAt: string;
  rateLimit: {
    limit: number | null;
    remaining: number | null;
    resetAt: string | null;
  };
  cached: boolean;
  error?: string;
}

interface CacheEntry {
  data: GitHubTrendingResponse;
  expiresAt: number;
  cachedAt: number;
}

const CACHE_TTL_MS = 30 * 60 * 1000;
const FRESH_COOLDOWN_MS = 2 * 60 * 1000;
const REVALIDATE_SECONDS = 1800;
const cache = new Map<string, CacheEntry>();
const inflightTrending = new Map<string, Promise<GitHubTrendingResponse>>();

export function buildGitHubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "DevHuntRadar/2.0",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

function daysAgoDate(days: number): string {
  const now = new Date();
  now.setDate(now.getDate() - days);
  return now.toISOString().split("T")[0];
}

export async function fetchGitHubTrending(
  options: GitHubTrendingOptions = {}
): Promise<GitHubTrendingResponse> {
  const {
    preset = "viral",
    language = "",
    topic = "",
    period = "weekly",
    sort = "stars",
    query = "",
    perPage = 24,
    fresh = false,
  } = options;

  const cacheKey = JSON.stringify({ preset, language, topic, period, sort, query, perPage });
  const hit = cache.get(cacheKey);
  const now = Date.now();
  if (hit && ((!fresh && hit.expiresAt > now) || (fresh && now - hit.cachedAt < FRESH_COOLDOWN_MS))) {
    return { ...hit.data, cached: true };
  }

  const existing = inflightTrending.get(cacheKey);
  if (existing) {
    return existing;
  }

  const task = loadGitHubTrending({
    preset,
    language,
    topic,
    period,
    sort,
    query,
    perPage,
    cacheKey,
    staleEntry: hit,
  }).finally(() => {
    inflightTrending.delete(cacheKey);
  });

  if (!fresh) {
    inflightTrending.set(cacheKey, task);
  }
  return task;
}

async function loadGitHubTrending(params: {
  preset: RepoPreset;
  language: string;
  topic: string;
  period: "daily" | "weekly" | "monthly" | "all";
  sort: "stars" | "updated" | "forks";
  query: string;
  perPage: number;
  cacheKey: string;
  staleEntry?: CacheEntry;
}): Promise<GitHubTrendingResponse> {
  const { preset, language, topic, period, sort, query, perPage, cacheKey, staleEntry: hit } =
    params;

  const qualifiers: string[] = [];
  if (query.trim()) {
    qualifiers.push(query.trim());
  }

  // GitHub Search API qualifiers (no parenthesized OR around topic: which returns 0)
  if (preset === "rising") {
    qualifiers.push(`created:>=${daysAgoDate(2)}`);
  } else if (preset === "devtools") {
    qualifiers.push("topic:developer-tools");
    qualifiers.push("stars:>=25");
    if (period !== "all") {
      qualifiers.push(
        `pushed:>=${daysAgoDate(period === "daily" ? 3 : period === "monthly" ? 30 : 14)}`
      );
    }
  } else if (preset === "ai") {
    qualifiers.push("topic:ai");
    qualifiers.push("stars:>=10");
    if (period !== "all") {
      qualifiers.push(
        `created:>=${daysAgoDate(period === "daily" ? 7 : period === "monthly" ? 45 : 21)}`
      );
    }
  } else if (preset === "hidden-gems") {
    qualifiers.push("stars:120..2500");
    if (period !== "all") {
      qualifiers.push(
        `pushed:>=${daysAgoDate(period === "daily" ? 3 : period === "weekly" ? 14 : 30)}`
      );
    }
  } else if (preset === "learning") {
    qualifiers.push("topic:awesome");
    qualifiers.push("stars:>=500");
  } else {
    // Default "viral"
    if (period === "daily") {
      qualifiers.push(`created:>=${daysAgoDate(2)}`);
    } else if (period === "weekly") {
      qualifiers.push(`created:>=${daysAgoDate(7)}`);
    } else if (period === "monthly") {
      qualifiers.push(`created:>=${daysAgoDate(30)}`);
    } else {
      qualifiers.push("stars:>=1000");
    }
  }

  if (language && language.toLowerCase() !== "all") {
    const normalizedLang = language.toLowerCase();
    if (normalizedLang === "ai/ml" || normalizedLang === "ai") {
      if (preset !== "ai") qualifiers.push("topic:machine-learning");
    } else if (normalizedLang === "web" || normalizedLang === "web development") {
      qualifiers.push("topic:web");
    } else {
      qualifiers.push(`language:"${language}"`);
    }
  }

  if (topic.trim()) {
    qualifiers.push(`topic:${topic.trim().toLowerCase().replace(/\s+/g, "-")}`);
  }

  const q = qualifiers.join(" ");
  const url = new URL("https://api.github.com/search/repositories");
  url.searchParams.set("q", q);
  url.searchParams.set(
    "sort",
    sort === "updated" ? "updated" : sort === "forks" ? "forks" : "stars"
  );
  url.searchParams.set("order", "desc");
  url.searchParams.set("per_page", String(Math.min(perPage, 50)));

  try {
    const res = await fetch(url.toString(), {
      headers: buildGitHubHeaders(),
      next: { revalidate: REVALIDATE_SECONDS },
    });

    const limitHeader = res.headers.get("x-ratelimit-limit");
    const remainingHeader = res.headers.get("x-ratelimit-remaining");
    const resetHeader = res.headers.get("x-ratelimit-reset");

    const rateLimit = {
      limit: limitHeader ? Number(limitHeader) : null,
      remaining: remainingHeader ? Number(remainingHeader) : null,
      resetAt: resetHeader ? new Date(Number(resetHeader) * 1000).toISOString() : null,
    };

    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { message?: string };
      const isRateLimit =
        res.status === 429 ||
        (res.status === 403 &&
          (rateLimit.remaining === 0 || /rate limit/i.test(errBody.message || "")));
      const message = isRateLimit
        ? "GitHub Search API quota reached temporarily. Please try again in a minute."
        : errBody.message || `GitHub API returned status ${res.status}`;

      if (hit) {
        return { ...hit.data, cached: true, rateLimit, error: message };
      }

      return {
        repos: [],
        totalCount: 0,
        syncedAt: new Date().toISOString(),
        rateLimit,
        cached: false,
        error: message,
      };
    }

    const json = (await res.json()) as {
      total_count: number;
      items: GitHubRepo[];
    };

    const result: GitHubTrendingResponse = {
      repos: (json.items || []).map((repo) => ({
        id: repo.id,
        name: repo.name,
        full_name: repo.full_name,
        html_url: repo.html_url,
        description: repo.description,
        stargazers_count: repo.stargazers_count,
        forks_count: repo.forks_count,
        open_issues_count: repo.open_issues_count,
        watchers_count: repo.watchers_count,
        language: repo.language,
        topics: repo.topics || [],
        created_at: repo.created_at,
        updated_at: repo.updated_at,
        pushed_at: repo.pushed_at,
        homepage: repo.homepage,
        default_branch: repo.default_branch,
        size: repo.size,
        license: repo.license ?? null,
        owner: {
          login: repo.owner.login,
          avatar_url: repo.owner.avatar_url,
          html_url: repo.owner.html_url,
        },
      })),
      totalCount: json.total_count || 0,
      syncedAt: new Date().toISOString(),
      rateLimit,
      cached: false,
    };

    cache.set(cacheKey, { data: result, expiresAt: Date.now() + CACHE_TTL_MS, cachedAt: Date.now() });
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to connect to GitHub API.";
    if (hit) {
      return { ...hit.data, cached: true, error: message };
    }
    return {
      repos: [],
      totalCount: 0,
      syncedAt: new Date().toISOString(),
      rateLimit: { limit: null, remaining: null, resetAt: null },
      cached: false,
      error: message,
    };
  }
}

import { NextResponse } from "next/server";
import { fetchGitHubTrending, type RepoPreset } from "@/lib/github/trending";
import { checkRateLimit, getClientIp } from "@/lib/utils/rate-limit";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  if (!checkRateLimit(`gh:${ip}`, 45, 60_000).allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const { searchParams } = new URL(request.url);
  const preset = (searchParams.get("preset") || "viral") as RepoPreset;
  const language = searchParams.get("language") || "";
  const topic = searchParams.get("topic") || "";
  const period = (searchParams.get("period") || "weekly") as
    | "daily"
    | "weekly"
    | "monthly"
    | "all";
  const sort = (searchParams.get("sort") || "stars") as "stars" | "updated" | "forks";
  const query = searchParams.get("q") || "";
  const perPage = Number(searchParams.get("perPage") || "24") || 24;
  const fresh = searchParams.get("fresh") === "1";

  const data = await fetchGitHubTrending({
    preset,
    language,
    topic,
    period,
    sort,
    query,
    perPage,
    fresh,
  });
  const headers: Record<string, string> =
    !fresh && !data.error
      ? { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" }
      : { "Cache-Control": "no-store" };
  return NextResponse.json(data, { headers });
}

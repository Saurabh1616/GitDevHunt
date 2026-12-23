import { NextResponse } from "next/server";
import {
  fetchGitHubFileContent,
  fetchGitHubRepoFullDetail,
} from "@/lib/github/repo-detail";
import { checkRateLimit, getClientIp } from "@/lib/utils/rate-limit";

export async function GET(request: Request) {
  const ip = getClientIp(request);
  if (!checkRateLimit(`gh-repo:${ip}`, 40, 60_000).allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const { searchParams } = new URL(request.url);
  const owner = searchParams.get("owner")?.trim() || "";
  const repo = searchParams.get("repo")?.trim() || "";
  const path = searchParams.get("path")?.trim() || "";
  const branch = searchParams.get("branch")?.trim() || "HEAD";

  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo are required" }, { status: 400 });
  }

  if (path) {
    const fileRes = await fetchGitHubFileContent(owner, repo, path, branch);
    if (fileRes.error) {
      return NextResponse.json({ error: fileRes.error }, { status: 400 });
    }
    return NextResponse.json(
      { content: fileRes.content, path },
      { headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=86400" } }
    );
  }

  const res = await fetchGitHubRepoFullDetail(owner, repo);
  if (res.error) {
    return NextResponse.json({ error: res.error }, { status: res.status || 400 });
  }

  return NextResponse.json(
    { detail: res.data },
    { headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=86400" } }
  );
}

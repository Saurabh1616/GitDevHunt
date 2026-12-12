import { NextResponse } from "next/server";
import { z } from "zod";
import { fetchGitHubRepoFullDetail } from "@/lib/github/repo-detail";
import { generateGitDiagram } from "@/lib/github/diagram";
import { checkRateLimit, getClientIp } from "@/lib/utils/rate-limit";

const schema = z.object({
  owner: z.string().trim().min(1).max(100),
  repo: z.string().trim().min(1).max(100),
  forceRefresh: z.boolean().optional(),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (!checkRateLimit(`diagram:${ip}`, 20, 60_000).allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const raw = await request.json().catch(() => null);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid owner and repo are required" }, { status: 400 });
  }

  const detailRes = await fetchGitHubRepoFullDetail(parsed.data.owner, parsed.data.repo);
  if (detailRes.error || !detailRes.data) {
    return NextResponse.json(
      { error: detailRes.error || "Repository not found" },
      { status: detailRes.status || 404 }
    );
  }

  const diagram = await generateGitDiagram(detailRes.data, Boolean(parsed.data.forceRefresh));
  return NextResponse.json({ diagram });
}

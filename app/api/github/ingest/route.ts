import { NextResponse } from "next/server";
import { z } from "zod";
import { generateGitingest } from "@/lib/github/gitingest";
import { checkRateLimit, getClientIp } from "@/lib/utils/rate-limit";

const schema = z.object({
  owner: z.string().trim().min(1).max(100),
  repo: z.string().trim().min(1).max(100),
  maxFiles: z.number().int().min(5).max(45).optional(),
  maxFileBytes: z.number().int().min(10_000).max(150_000).optional(),
  includeExtensions: z.array(z.string()).optional(),
  excludePattern: z.string().max(200).optional(),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (!checkRateLimit(`ingest:${ip}`, 15, 60_000).allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const raw = await request.json().catch(() => null);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid Gitingest request" }, { status: 400 });
  }

  try {
    const result = await generateGitingest(parsed.data);
    return NextResponse.json({ ingest: result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate Gitingest digest" },
      { status: 400 }
    );
  }
}

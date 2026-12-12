import { NextResponse } from "next/server";
import { z } from "zod";
import { runRepoSecurityScan } from "@/lib/github/security-scan";
import { checkRateLimit, getClientIp } from "@/lib/utils/rate-limit";

const schema = z.object({
  owner: z.string().trim().min(1).max(100),
  repo: z.string().trim().min(1).max(100),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (!checkRateLimit(`sec:${ip}`, 20, 60_000).allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const raw = await request.json().catch(() => null);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "owner and repo are required" }, { status: 400 });
  }

  try {
    const scan = await runRepoSecurityScan(parsed.data.owner, parsed.data.repo);
    return NextResponse.json({ scan });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Security scan failed" },
      { status: 400 }
    );
  }
}

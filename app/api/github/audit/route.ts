import { NextResponse } from "next/server";
import { z } from "zod";
import { runQualityAndDevWorkbenchAudit } from "@/lib/github/quality-audit";
import { checkRateLimit, getClientIp } from "@/lib/utils/rate-limit";

const schema = z.object({
  owner: z.string().trim().min(1).max(100),
  repo: z.string().trim().min(1).max(100),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (!checkRateLimit(`audit:${ip}`, 25, 60_000).allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const raw = await request.json().catch(() => null);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "owner and repo are required" }, { status: 400 });
  }

  try {
    const audit = await runQualityAndDevWorkbenchAudit(parsed.data.owner, parsed.data.repo);
    return NextResponse.json({ audit });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Quality audit failed" },
      { status: 400 }
    );
  }
}

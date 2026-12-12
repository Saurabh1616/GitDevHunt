import { NextResponse } from "next/server";
import { z } from "zod";
import { generateRepoSummary } from "@/lib/ai/provider";
import { checkRateLimit, getClientIp } from "@/lib/utils/rate-limit";

const schema = z.object({
  full_name: z.string().trim().min(1),
  description: z.string().nullable().optional(),
  language: z.string().nullable().optional(),
  languages: z.array(z.string()).default([]),
  topics: z.array(z.string()).default([]),
  stars: z.number().default(0),
  forks: z.number().default(0),
  topPaths: z.array(z.string()).default([]),
  readmeExcerpt: z.string().default(""),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (!checkRateLimit(`ai-sum:${ip}`, 20, 60_000).allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  const raw = await request.json().catch(() => null);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid repository payload" }, { status: 400 });
  }

  const summary = await generateRepoSummary({
    full_name: parsed.data.full_name,
    description: parsed.data.description ?? null,
    language: parsed.data.language ?? null,
    languages: parsed.data.languages,
    topics: parsed.data.topics,
    stars: parsed.data.stars,
    forks: parsed.data.forks,
    topPaths: parsed.data.topPaths,
    readmeExcerpt: parsed.data.readmeExcerpt,
  });

  return NextResponse.json({ summary });
}

import { NextResponse } from "next/server";
import { fetchGitHubTrending } from "@/lib/github/trending";

export async function GET() {
  const presets = ["viral", "devtools", "ai", "hidden-gems"] as const;
  const pickedPreset = presets[Math.floor(Math.random() * presets.length)];
  const data = await fetchGitHubTrending({ preset: pickedPreset, perPage: 20 });

  if (!data.repos || data.repos.length === 0) {
    return NextResponse.json({ full_name: null });
  }

  const picked = data.repos[Math.floor(Math.random() * data.repos.length)];
  return NextResponse.json({ full_name: picked.full_name });
}

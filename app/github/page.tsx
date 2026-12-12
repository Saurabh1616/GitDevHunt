import React, { Suspense } from "react";
import { fetchGitHubTrending, type RepoPreset } from "@/lib/github/trending";
import { GitHubClient } from "@/components/discovery/github-client";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Explore Viral & Helpful GitHub Repos",
  description: "Live viral and helpful GitHub repositories filtered by preset, language, topics, and activity.",
};

export default async function GitHubTrendingPage({
  searchParams,
}: {
  searchParams: Promise<{
    preset?: RepoPreset;
    language?: string;
    topic?: string;
    period?: "daily" | "weekly" | "monthly" | "all";
    sort?: "stars" | "updated" | "forks";
    q?: string;
  }>;
}) {
  const sp = await searchParams;
  const initialData = await fetchGitHubTrending({
    preset: sp.preset || "viral",
    language: sp.language || "",
    topic: sp.topic || "",
    period: sp.period || "weekly",
    sort: sp.sort || "stars",
    query: sp.q || "",
    perPage: 24,
  });

  return (
    <Suspense fallback={<div className="p-12 text-center text-sm text-[var(--text-secondary)]">Scanning GitHub API...</div>}>
      <GitHubClient initialData={initialData} />
    </Suspense>
  );
}

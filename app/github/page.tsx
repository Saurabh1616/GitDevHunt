import React, { Suspense } from "react";
import { fetchGitHubTrending } from "@/lib/github/trending";
import { GitHubClient } from "@/components/discovery/github-client";

export const revalidate = 1800;

export const metadata = {
  title: "Explore Viral & Helpful GitHub Repos",
  description: "Live viral and helpful GitHub repositories filtered by preset, language, topics, and activity.",
};

export default async function GitHubTrendingPage() {
  const initialData = await fetchGitHubTrending({
    preset: "viral",
    language: "",
    topic: "",
    period: "weekly",
    sort: "stars",
    query: "",
    perPage: 24,
  });

  return (
    <Suspense fallback={<div className="p-12 text-center text-sm text-[var(--text-secondary)]">Scanning GitHub API...</div>}>
      <GitHubClient initialData={initialData} />
    </Suspense>
  );
}

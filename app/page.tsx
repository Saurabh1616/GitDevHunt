import React from "react";
import { HomeClient } from "@/components/discovery/home-client";
import { fetchGitHubTrending } from "@/lib/github/trending";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  // Fetch only the 2 primary feeds on SSR to conserve GitHub's 10/min unauthenticated search quota;
  // other preset tabs lazy-load on click and cache for 15 minutes.
  const [viralRes, risingRes] = await Promise.all([
    fetchGitHubTrending({ preset: "viral", period: "weekly", sort: "stars", perPage: 9 }),
    fetchGitHubTrending({ preset: "rising", period: "daily", sort: "stars", perPage: 9 }),
  ]);

  return (
    <HomeClient
      viralRepos={viralRes.repos}
      risingRepos={risingRes.repos}
      rateLimitRemaining={risingRes.rateLimit.remaining ?? viralRes.rateLimit.remaining}
      rateLimitLimit={risingRes.rateLimit.limit ?? viralRes.rateLimit.limit}
      error={viralRes.error || risingRes.error}
    />
  );
}

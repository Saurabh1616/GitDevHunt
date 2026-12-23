import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { fetchGitHubRepoFullDetail } from "@/lib/github/repo-detail";
import { generateGitDiagram } from "@/lib/github/diagram";
import { RepoDetailClient } from "@/components/github/repo-detail-client";
import { RepoDetailFallback } from "@/components/github/repo-detail-fallback";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ owner: string; name: string }>;
}): Promise<Metadata> {
  const { owner, name } = await params;
  return {
    title: `${owner}/${name} — Full Repo Detail & GitDiagram`,
    description: `Inspect full repository details, file tree, README, contributors, and interactive GitDiagram for ${owner}/${name}.`,
  };
}

export default async function RepoDetailPage({
  params,
}: {
  params: Promise<{ owner: string; name: string }>;
}) {
  const { owner, name } = await params;
  const res = await fetchGitHubRepoFullDetail(owner, name);

  if (res.rateLimited) {
    return <RepoDetailFallback owner={owner} repo={name} serverResetAt={res.resetAt} />;
  }

  if (res.error || !res.data) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold">Repository Unavailable</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          {res.error || `Could not load ${owner}/${name} from GitHub.`}
        </p>
        <div className="flex justify-center gap-2 pt-2">
          <Link href="/github">
            <Button size="sm">Back to GitHub Radar</Button>
          </Link>
          <Link href="/diagram">
            <Button size="sm" variant="secondary">Try Another Repo</Button>
          </Link>
        </div>
      </div>
    );
  }

  const initialDiagram = await generateGitDiagram(res.data);

  return <RepoDetailClient detail={res.data} initialDiagram={initialDiagram} />;
}

import React from "react";
import type { Metadata } from "next";
import { RepoDetailFallback } from "@/components/github/repo-detail-fallback";

export const revalidate = 86400;

export function generateStaticParams() {
  return [];
}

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
  return <RepoDetailFallback owner={owner} repo={name} />;
}

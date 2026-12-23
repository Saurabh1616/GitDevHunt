import React from "react";
import Link from "next/link";
import { BrandLogo } from "@/components/ui/brand-logo";

export function Footer() {
  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <Link href="/" aria-label="DevHunt Home" className="shrink-0">
              <BrandLogo variant="wordmark" height={22} />
            </Link>
            <span className="hidden sm:inline text-xs text-[var(--text-secondary)]">
              — Live GitHub discovery, architecture diagrams &amp; security audits.
            </span>
          </div>

          <div className="flex flex-wrap gap-5 text-xs text-[var(--text-secondary)]">
            <Link href="/github?preset=viral" prefetch={false} className="hover:text-[var(--text-primary)]">
              Viral
            </Link>
            <Link href="/github?preset=devtools" prefetch={false} className="hover:text-[var(--text-primary)]">
              DevTools
            </Link>
            <Link href="/github?preset=ai" prefetch={false} className="hover:text-[var(--text-primary)]">
              AI
            </Link>
            <Link href="/github?preset=hidden-gems" prefetch={false} className="hover:text-[var(--text-primary)]">
              Hidden Gems
            </Link>
            <Link href="/github?preset=learning" prefetch={false} className="hover:text-[var(--text-primary)]">
              Learning
            </Link>
            <Link href="/diagram" className="text-[var(--text-primary)] font-medium hover:underline">
              GitDiagram
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

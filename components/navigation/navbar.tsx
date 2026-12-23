"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Compass,
  Flame,
  Menu,
  Moon,
  Network,
  Search,
  Shuffle,
  Sparkles,
  Sun,
  Wrench,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useTheme } from "@/components/layout/theme-provider";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/ui/brand-logo";

const NAV_LINKS = [
  { href: "/", label: "Radar", icon: Flame },
  { href: "/github", label: "Explore", icon: Compass },
  { href: "/github?preset=devtools", label: "DevTools", icon: Wrench },
  { href: "/github?preset=ai", label: "AI Repos", icon: Sparkles },
  { href: "/diagram", label: "GitDiagram", icon: Network },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [surprising, setSurprising] = useState(false);

  const handleSurpriseMe = async () => {
    setSurprising(true);
    try {
      const res = await fetch("/api/github/random");
      const data = (await res.json()) as { full_name?: string | null };
      if (data.full_name) {
        router.push(`/repo/${data.full_name}`);
      } else {
        router.push("/github");
      }
    } catch {
      router.push("/github");
    } finally {
      setSurprising(false);
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center shrink-0 group" aria-label="DevHunt Home">
            <BrandLogo
              variant="wordmark"
              height={26}
              className="transition-opacity duration-150 group-hover:opacity-85"
            />
          </Link>

          <nav className="hidden lg:flex items-center gap-0.5">
            {NAV_LINKS.map((item) => {
              const baseHref = item.href.split("?")[0];
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname === baseHref && !item.href.includes("?");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  className={cn(
                    "rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors",
                    active
                      ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => window.dispatchEvent(new Event("devhunt:open-cmd"))}
            className="hidden xl:flex items-center gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs whitespace-nowrap shrink-0 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Search className="h-3.5 w-3.5" />
              <span>Search or paste repo</span>
            </span>
            <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-mono">
              ⌘K
            </kbd>
          </button>

          <Button
            variant="ghost"
            size="icon"
            onClick={() => window.dispatchEvent(new Event("devhunt:open-cmd"))}
            aria-label="Search repositories"
            title="Search or paste owner/repo (⌘K)"
            className="xl:hidden shrink-0"
          >
            <Search className="h-4 w-4 text-[var(--text-secondary)]" />
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleSurpriseMe}
            disabled={surprising}
            title="Open a random viral GitHub repo"
            className="hidden sm:inline-flex whitespace-nowrap shrink-0"
          >
            <Shuffle className={cn("h-3.5 w-3.5", surprising && "animate-spin")} />
            <span>Random</span>
          </Button>

          <Link href="/diagram" className="hidden sm:block shrink-0">
            <Button size="sm" variant="default" className="whitespace-nowrap">
              Diagram Repo
            </Button>
          </Link>

          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4 text-[var(--text-secondary)]" />
            ) : (
              <Moon className="h-4 w-4 text-[var(--text-secondary)]" />
            )}
          </Button>

          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMobileOpen((p) => !p)}
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 lg:hidden space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5">
            {NAV_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-2 rounded-md border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </Link>
              );
            })}
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setMobileOpen(false);
              handleSurpriseMe();
            }}
            className="w-full"
          >
            <Shuffle className="h-3.5 w-3.5" />
            Random Viral Repo
          </Button>
        </div>
      )}
    </header>
  );
}

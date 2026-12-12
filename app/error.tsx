"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h2 className="text-xl font-semibold">Signal Interrupted</h2>
      <p className="mt-2 text-sm text-[var(--text-secondary)]">
        {error.message || "An unexpected error occurred while rendering this view."}
      </p>
      <div className="mt-6 flex items-center gap-3">
        <Button onClick={reset} size="sm">
          <RotateCcw className="h-3.5 w-3.5" />
          Try Again
        </Button>
        <Link href="/">
          <Button variant="secondary" size="sm">
            Back to Radar
          </Button>
        </Link>
      </div>
    </div>
  );
}

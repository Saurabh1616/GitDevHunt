import React from "react";
import { cn } from "@/lib/utils/cn";

interface BrandLogoProps {
  variant?: "wordmark" | "mark";
  className?: string;
  height?: number;
}

export function BrandLogo({
  variant = "wordmark",
  className,
  height = 28,
}: BrandLogoProps) {
  if (variant === "mark") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/logo-mark.png"
        alt="DevHunt"
        width={height}
        height={height}
        className={cn("shrink-0 object-contain select-none", className)}
      />
    );
  }

  const cssHeight = `${height / 16}rem`;

  return (
    <span className={cn("inline-flex shrink-0 items-center select-none", className)}>
      {/* Light theme: dark navy wordmark */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo-light.png"
        alt="DevHunt"
        width={Math.round((height * 300) / 81)}
        height={height}
        className="block dark:hidden object-contain"
        style={{ height: cssHeight, width: "auto" }}
      />
      {/* Dark theme: light wordmark */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo-dark.png"
        alt="DevHunt"
        width={Math.round((height * 300) / 81)}
        height={height}
        className="hidden dark:block object-contain"
        style={{ height: cssHeight, width: "auto" }}
      />
    </span>
  );
}

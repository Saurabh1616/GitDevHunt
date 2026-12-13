import React from "react";
import { cn } from "@/lib/utils/cn";

interface BrandLogoProps {
  size?: number;
  className?: string;
}

export function BrandLogo({ size = 28, className }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="7"
        className="fill-[#111114] stroke-[#27272a]"
        strokeWidth="1.25"
      />
      {/* Geometric D monogram + radar sweep arc */}
      <path
        d="M9.5 8.5H15.25C19.806 8.5 23 11.694 23 16C23 20.306 19.806 23.5 15.25 23.5H9.5V8.5Z"
        stroke="#FAFAFA"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {/* Git signal line & emerald beacon */}
      <path
        d="M15.25 16L21.5 10"
        stroke="#10B981"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <circle cx="15.25" cy="16" r="2.35" fill="#10B981" />
      <circle cx="21.5" cy="10" r="1.4" fill="#34D399" />
    </svg>
  );
}

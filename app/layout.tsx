import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { ThemeProvider } from "@/components/layout/theme-provider";
import { Navbar } from "@/components/navigation/navbar";
import { Footer } from "@/components/layout/footer";
import { CommandPalette } from "@/components/layout/command-palette";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "DevHunt — Viral & Helpful GitHub Repos + Developer Workbench",
    template: "%s | DevHunt",
  },
  description:
    "Discover viral and helpful GitHub repositories, inspect full repository intelligence, and generate interactive GitDiagram architecture visualizations.",
  openGraph: {
    title: "DevHunt — GitHub Discovery & Developer Workbench",
    description:
      "Discover viral and helpful GitHub repositories with GitDiagram, Gitingest, Gitpod, GitMVP, Codecov CI, and OSV security scans.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] selection:bg-emerald-500/25 selection:text-emerald-200">
        <ThemeProvider>
          <Navbar />
          <CommandPalette />
          <main className="flex-1">{children}</main>
          <Footer />
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}

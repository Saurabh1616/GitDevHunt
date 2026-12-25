import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "GitHub Repo Architecture Diagrams",
  description: "Turn any public GitHub repository into an interactive architecture diagram you can zoom, browse and export.",
};

export default function DiagramLayout({ children }: { children: React.ReactNode }) {
  return children;
}

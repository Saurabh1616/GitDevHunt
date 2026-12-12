# DevHunt — Viral & Helpful GitHub Repos + Developer Workbench

> **"VIRAL & HELPFUL REPOS, DIAGRAMMED IN SECONDS."**  
> Discover viral and helpful GitHub repositories, inspect full repository intelligence (languages, contributors, commits, file tree, README, AI breakdown), and visualize any codebase with interactive Mermaid GitDiagrams.

## Features

- **Viral & Helpful GitHub Radar (`/`, `/github`)**: Live GitHub REST API discovery with curated presets (`Viral`, `Rising 48h`, `Helpful DevTools`, `Viral AI`, `Hidden Gems`, `Learning & Awesome`), language/topic/period/sort filters, 10-minute in-memory caching, and real rate-limit telemetry.
- **Full Repository Detail (`/repo/[owner]/[name]`)**: Complete repository overview (stars, forks, open issues, license, release tag, language breakdown bar, top contributors, recent commits, README viewer, and interactive file tree + code viewer).
- **Interactive GitDiagram (`#diagram`, `/diagram`)**: Turns any GitHub repository into a clickable Mermaid `flowchart TD` architecture diagram with zoom/pan controls, layer summaries, node-to-file-tree navigation, Mermaid code copy, and SVG export.
- **AI / Deterministic Repo Breakdown**: Explains what a repository does, why developers star/use it, key features, getting started tips, and an **"Explain Like I'm a Beginner"** mode (works with Gemini/Groq/OpenRouter/OpenAI or runs cleanly via the built-in metadata/README fallback).

## Environment Variables (`.env.example`)

| Variable | Required | Description |
| --- | --- | --- |
| `GITHUB_TOKEN` | Optional | Increases GitHub REST API limit from 60/hr to 5,000/hr |
| `AI_PROVIDER` | Optional | `gemini`, `groq`, `openrouter`, or `openai` |
| `AI_API_KEY` | Optional | API key for the chosen provider (or set `GEMINI_API_KEY`, `GROQ_API_KEY`, etc.) |
| `AI_MODEL` | Optional | Override default model |
| `NEXT_PUBLIC_SITE_URL` | Optional | Base site URL |

## Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

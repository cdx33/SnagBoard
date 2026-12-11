import type { NextConfig } from "next";
import { formatEnvProblems, parseEnv } from "./src/server/env-schema";

// On Vercel builds, fail early with a readable list instead of a broken deploy.
if (process.env.VERCEL) {
  const result = parseEnv(process.env);
  if (!result.ok) {
    throw new Error(`Snagboard is not configured.\n${formatEnvProblems(result.problems)}`);
  }
}

const nextConfig: NextConfig = {
  // Snagboard pages are per-request (cookies, live project state), so we use the classic
  // dynamic rendering model instead of Cache Components. See PROGRESS.md decisions.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  poweredByHeader: false,
  // Send to… reads its templates from prompts/send at runtime (SPEC §9.1).
  outputFileTracingIncludes: {
    "/api/p/*/send": ["./prompts/send/*.md"],
    "/api/p/*/send/*": ["./prompts/send/*.md"],
    "/api/p/*/sends": ["./prompts/send/*.md"],
    // B17: the Cursor rules file (SPEC §9.5).
    "/api/p/*/cursor-rules.mdc": ["./prompts/cursor/*.mdc"],
    // B19: Fix with Venn proposal → Download ZIP (tasks.md wording from the template).
    "/api/p/*/venn.zip": ["./prompts/send/*.md"],
    "/p/*/cursor-rules": ["./prompts/cursor/*.mdc"],
    // The guide links the Claude Project instructions (SPEC §8.5).
    "/docs/claude-project.md": ["./docs/CLAUDE-PROJECT.md"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default nextConfig;

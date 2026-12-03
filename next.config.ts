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

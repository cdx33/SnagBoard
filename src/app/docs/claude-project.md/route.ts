import { readFile } from "node:fs/promises";
import path from "node:path";
import { handle } from "@/server/http";

/** `docs/CLAUDE-PROJECT.md`, read-only, for the "How Snagboard works" guide (SPEC §8.5). Traced in `next.config.ts`. */
export const GET = handle(async () => {
  const body = await readFile(path.join(process.cwd(), "docs", "CLAUDE-PROJECT.md"), "utf8");
  return new Response(body, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": 'inline; filename="CLAUDE-PROJECT.md"',
      "cache-control": "public, max-age=300",
    },
  });
});

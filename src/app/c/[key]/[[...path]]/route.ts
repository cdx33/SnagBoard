import { createHash } from "node:crypto";
import { ApiError } from "@/server/http";
import { resolveHub } from "@/server/hub/access";
import { renderHub } from "@/server/hub/pages";
import { appOrigin } from "@/server/exports/response";
import { projectRevision } from "@/server/revision";
import { backfillLater } from "@/server/visual-facts";

/**
 * Claude hub (SPEC §9.3, PACKAGE-FORMAT §7): read-only Markdown / JSON pages behind the Claude key. No cookies, no
 * writes. Unknown or disabled key → 404; 120 requests / minute / key → 429; ETag + `public, max-age=60`; noindex.
 */

const BASE_HEADERS = { "x-robots-tag": "noindex, nofollow", "access-control-allow-origin": "*" };

function text(status: number, body: string, extra: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { ...BASE_HEADERS, "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", ...extra } });
}

export async function GET(req: Request, { params }: RouteContext<"/c/[key]/[[...path]]">): Promise<Response> {
  const { key, path } = await params;
  const raw = (path ?? []).join("/") || "index.md";
  const m = /^(.+)\.(md|json)$/.exec(raw);
  if (!m) return text(404, "Not found. Start at index.md.");
  const page = m[1]!;
  const ext = m[2] === "json" ? "json" : "md";
  if (page === "data" && ext === "md") return text(404, "Not found. data.json only.");

  const access = await resolveHub(key);
  if (!access.ok) {
    return access.status === 429
      ? text(429, "Too many requests. Wait a minute.", { "retry-after": String(access.retryAfter) })
      : text(404, "Not found.");
  }
  const project = access.project;
  const url = new URL(req.url);
  const revision = await projectRevision(project);
  const day = new Date().toISOString().slice(0, 10);
  const etag = `W/"${createHash("sha1").update([revision, raw, url.search, day].join("|")).digest("base64url").slice(0, 24)}"`;
  const headers = { ...BASE_HEADERS, etag, "cache-control": "public, max-age=60", vary: "accept-encoding" };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });

  let result;
  try {
    result = await renderHub(project, key, appOrigin(req), page, url.searchParams);
  } catch (err) {
    if (err instanceof ApiError && err.code === "bad_request") return text(400, err.message);
    console.error("hub page failed", raw, err);
    return text(500, "Something went wrong. Try again.");
  }
  if (!result) return text(404, "Not found. Start at index.md.");
  backfillLater(project.id);
  if (result.kind === "data") return Response.json(result.json, { headers });
  if (ext === "json") return Response.json(result.page.json, { headers });
  return new Response(result.page.md, { headers: { ...headers, "content-type": "text/markdown; charset=utf-8" } });
}

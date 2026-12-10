import "server-only";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "./db";
import { buildShots, claudeHubs, events, featureCatalogue, featureOccurrences, issues, projectFeatures, replies, screens, type Project } from "./db/schema";

/**
 * A cheap fingerprint of everything the polled views show (SPEC §3: polling every 10 s). One indexed
 * query: newest change time and live counts of issues, screens, replies, build shots and events.
 * Any write changes it, so it can drive ETags (304 when nothing changed) and the dashboard refresh.
 */
export async function projectRevision(project: Project): Promise<string> {
  const id = project.id;
  const result = await getDb().execute<{ rev: string }>(sql`
    select concat_ws('|',
      (select max(${issues.updatedAt})::text || ':' || count(*) filter (where ${issues.deletedAt} is null) from ${issues} where ${issues.projectId} = ${id}),
      (select max(${screens.updatedAt})::text || ':' || count(*) filter (where ${screens.deletedAt} is null) from ${screens} where ${screens.projectId} = ${id}),
      (select max(${events.createdAt})::text from ${events} where ${events.projectId} = ${id}),
      (select max(coalesce(${replies.deletedAt}, ${replies.createdAt}))::text || ':' || count(*) filter (where ${replies.deletedAt} is null)
         from ${replies} join ${issues} on ${issues.id} = ${replies.issueId} where ${issues.projectId} = ${id}),
      (select max(greatest(${buildShots.createdAt}, ${buildShots.overlayUpdatedAt}))::text from ${buildShots} join ${screens} on ${screens.id} = ${buildShots.screenId} where ${screens.projectId} = ${id}),
      (select max(${projectFeatures.updatedAt})::text || ':' || count(*) from ${projectFeatures} where ${projectFeatures.projectId} = ${id}),
      (select max(${featureOccurrences.createdAt})::text || ':' || count(*) from ${featureOccurrences} where ${featureOccurrences.projectId} = ${id}),
      (select max(${featureCatalogue.updatedAt})::text from ${featureCatalogue}),
      (select max(${claudeHubs.updatedAt})::text from ${claudeHubs} where ${claudeHubs.projectId} = ${id})
    ) as rev`);
  const raw = [result.rows[0]?.rev ?? "", project.version, project.status, process.env.VERCEL_GIT_COMMIT_SHA ?? "dev"].join("#");
  return createHash("sha1").update(raw).digest("base64url").slice(0, 20);
}

/**
 * JSON for a polled GET with an ETag from `projectRevision`: when the browser's copy is current the
 * answer is an empty 304 and `build` never runs. `no-cache` makes the browser revalidate every time.
 * `vary` lets one URL carry separate representations (none of ours do today, kept for safety).
 */
export async function revisionedJson(
  req: Request,
  project: Project,
  build: (revision: string) => Promise<unknown>,
  vary = "",
): Promise<Response> {
  const revision = await projectRevision(project);
  const etag = `W/"${revision}${vary ? `-${vary}` : ""}"`;
  const headers = { etag, "cache-control": "private, no-cache" };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return NextResponse.json(await build(revision), { headers });
}

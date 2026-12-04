import { handleUpload } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { LIMITS } from "@shared/constants";
import { BLOB_CONTENT_TYPES, BLOB_MAX_BYTES, parseProjectBlobPath, uploadClientPayloadSchema } from "@/lib/import/schemas";
import { buildShotClientPayloadSchema, BUILD_SHOT_TYPES, parseBuildShotPath } from "@/lib/step/build-shot";
import { getTeam } from "@/server/auth/team";
import { assertSameOrigin } from "@/server/auth/request";
import { blobToken } from "@/server/blob";
import { ApiError, handle, parseJson } from "@/server/http";
import { assertImporting } from "@/server/services/import";
import { assertBuildShotTarget } from "@/server/services/steps";

/** Only token requests are accepted (we never rely on `onUploadCompleted`, SPEC §3). */
const tokenRequestSchema = z.object({
  type: z.literal("blob.generate-client-token", { error: "Unsupported upload event." }),
  payload: z.object({
    pathname: z.string().min(1).max(300),
    multipart: z.boolean(),
    clientPayload: z.string().max(2000).nullable(),
  }),
});

function parsePayload(clientPayload: string | null): unknown {
  try {
    return JSON.parse(clientPayload ?? "null");
  } catch {
    return null;
  }
}

/** Import files (team, project still importing). */
async function importTokenOptions(pathname: string, clientPayload: string | null) {
  const target = parseProjectBlobPath(pathname);
  if (!target) return null;
  if (!(await getTeam())) throw new ApiError("unauthorized", "Team only. Unlock with the team passcode.");
  const parsed = uploadClientPayloadSchema.safeParse(parsePayload(clientPayload));
  if (!parsed.success || parsed.data.projectId !== target.projectId) throw new ApiError("forbidden", "Upload path and project don't match.");
  await assertImporting(target.projectId);
  return {
    allowedContentTypes: BLOB_CONTENT_TYPES[target.kind],
    maximumSizeInBytes: BLOB_MAX_BYTES[target.kind],
    addRandomSuffix: false,
    allowOverwrite: true,
  };
}

/** Build shots (any link holder: the project slug in the payload is the access key). */
async function buildShotTokenOptions(pathname: string, clientPayload: string | null) {
  const target = parseBuildShotPath(pathname);
  if (!target) return null;
  const parsed = buildShotClientPayloadSchema.safeParse(parsePayload(clientPayload));
  if (!parsed.success) throw new ApiError("forbidden", "Upload path and project don't match.");
  await assertBuildShotTarget(parsed.data.slug, target.projectId, target.screenKey);
  return {
    allowedContentTypes: [...BUILD_SHOT_TYPES],
    maximumSizeInBytes: LIMITS.buildShotMaxBytes,
    addRandomSuffix: false,
    allowOverwrite: false,
  };
}

/**
 * Client-upload token route (browser → Blob directly, avoiding the 4.5 MB body limit). Only issues
 * tokens; we never rely on `onUploadCompleted` — the client posts metadata itself.
 */
export const POST = handle(async (req: Request) => {
  assertSameOrigin(req);

  const body = await parseJson(req, tokenRequestSchema);

  const result = await handleUpload({
    body,
    request: req,
    token: blobToken(),
    onBeforeGenerateToken: async (pathname, clientPayload) => {
      const options = (await importTokenOptions(pathname, clientPayload)) ?? (await buildShotTokenOptions(pathname, clientPayload));
      if (!options) throw new ApiError("forbidden", "Uploads must go to a project file path.");
      return options;
    },
  });
  return NextResponse.json(result);
});

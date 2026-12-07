import { NextResponse } from "next/server";
import { LIMITS } from "@shared/constants";
import { FILE_CONTENT_TYPES, FILE_MAX_BYTES, parseProjectFilePath, uploadClientPayloadSchema } from "@/lib/import/schemas";
import { buildShotClientPayloadSchema, BUILD_SHOT_TYPES, parseBuildShotPath } from "@/lib/step/build-shot";
import { uploadUrlRequestSchema, type UploadUrlResponse } from "@/lib/storage-upload";
import { getTeam } from "@/server/auth/team";
import { assertSameOrigin } from "@/server/auth/request";
import { ApiError, formatBytes, handle, parseJson } from "@/server/http";
import { assertImporting, assertReady } from "@/server/services/import";
import { assertBuildShotTarget } from "@/server/services/steps";
import { getStorage } from "@/server/storage";

interface UploadRules {
  allowedContentTypes: readonly string[];
  maxBytes: number;
  overwrite: boolean;
}

function parsePayload(clientPayload: string | null): unknown {
  try {
    return JSON.parse(clientPayload ?? "null");
  } catch {
    return null;
  }
}

/** Import files (team, project still importing). Overwritable, so a resumed import can re-upload. Refresh files: team, ready project. */
async function importRules(pathname: string, clientPayload: string | null): Promise<UploadRules | null> {
  const target = parseProjectFilePath(pathname);
  if (!target) return null;
  if (!(await getTeam())) throw new ApiError("unauthorized", "Team only. Unlock with the team passcode.");
  const parsed = uploadClientPayloadSchema.safeParse(parsePayload(clientPayload));
  if (!parsed.success || parsed.data.projectId !== target.projectId) throw new ApiError("forbidden", "Upload path and project don't match.");
  // Refresh design data (SPEC §10) writes new revision paths of a ready project; never overwrites.
  if (target.refresh) {
    await assertReady(target.projectId);
    return { allowedContentTypes: FILE_CONTENT_TYPES[target.kind], maxBytes: FILE_MAX_BYTES[target.kind], overwrite: false };
  }
  await assertImporting(target.projectId);
  return { allowedContentTypes: FILE_CONTENT_TYPES[target.kind], maxBytes: FILE_MAX_BYTES[target.kind], overwrite: true };
}

/** Build shots (any link holder: the project slug in the payload is the access key). Never overwrite. */
async function buildShotRules(pathname: string, clientPayload: string | null): Promise<UploadRules | null> {
  const target = parseBuildShotPath(pathname);
  if (!target) return null;
  const parsed = buildShotClientPayloadSchema.safeParse(parsePayload(clientPayload));
  if (!parsed.success) throw new ApiError("forbidden", "Upload path and project don't match.");
  await assertBuildShotTarget(parsed.data.slug, target.projectId, target.screenKey, target.platform);
  return { allowedContentTypes: BUILD_SHOT_TYPES, maxBytes: LIMITS.buildShotMaxBytes, overwrite: false };
}

/**
 * Signed upload URL (browser → storage directly, avoiding Vercel's 4.5 MB body limit). The signature
 * binds the path, content type and exact size; the client posts metadata to our API after the upload.
 */
export const POST = handle(async (req: Request) => {
  assertSameOrigin(req);
  const body = await parseJson(req, uploadUrlRequestSchema);
  const rules = (await importRules(body.pathname, body.clientPayload)) ?? (await buildShotRules(body.pathname, body.clientPayload));
  if (!rules) throw new ApiError("forbidden", "Uploads must go to a project file path.");
  if (!rules.allowedContentTypes.includes(body.contentType)) {
    throw new ApiError("unprocessable", `This file type isn't allowed here (${rules.allowedContentTypes.join(", ")}).`);
  }
  if (body.size > rules.maxBytes) throw new ApiError("payload_too_large", `The file is too large (max ${formatBytes(rules.maxBytes)}).`);

  const storage = getStorage();
  const signed = await storage.presignPut({ key: body.pathname, contentType: body.contentType, size: body.size, overwrite: rules.overwrite });
  return NextResponse.json({ ...signed, publicUrl: storage.publicUrl(body.pathname) } satisfies UploadUrlResponse);
});

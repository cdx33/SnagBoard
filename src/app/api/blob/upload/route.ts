import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { BLOB_CONTENT_TYPES, BLOB_MAX_BYTES, parseProjectBlobPath, uploadClientPayloadSchema } from "@/lib/import/schemas";
import { getTeam } from "@/server/auth/team";
import { assertSameOrigin } from "@/server/auth/request";
import { blobToken } from "@/server/blob";
import { ApiError, handle } from "@/server/http";
import { assertImporting } from "@/server/services/import";

/**
 * Client-upload token route (browser → Blob directly, avoiding the 4.5 MB body limit). Only issues
 * tokens; we never rely on `onUploadCompleted` — the wizard registers screens itself.
 */
export const POST = handle(async (req: Request) => {
  if (!(await getTeam())) throw new ApiError("unauthorized", "Team only. Unlock with the team passcode.");
  assertSameOrigin(req);

  let body: HandleUploadBody;
  try {
    body = (await req.json()) as HandleUploadBody;
  } catch {
    throw new ApiError("bad_request", "Request body must be JSON.");
  }
  if (body?.type !== "blob.generate-client-token") throw new ApiError("bad_request", "Unsupported upload event.");

  const result = await handleUpload({
    body,
    request: req,
    token: blobToken(),
    onBeforeGenerateToken: async (pathname, clientPayload) => {
      const target = parseProjectBlobPath(pathname);
      if (!target) throw new ApiError("forbidden", "Uploads must go to a project file path.");
      let payload: unknown = null;
      try {
        payload = JSON.parse(clientPayload ?? "null");
      } catch {
        // handled below
      }
      const parsed = uploadClientPayloadSchema.safeParse(payload);
      if (!parsed.success || parsed.data.projectId !== target.projectId) throw new ApiError("forbidden", "Upload path and project don't match.");
      await assertImporting(target.projectId);
      return {
        allowedContentTypes: BLOB_CONTENT_TYPES[target.kind],
        maximumSizeInBytes: BLOB_MAX_BYTES[target.kind],
        addRandomSuffix: false,
        allowOverwrite: true,
      };
    },
  });
  return NextResponse.json(result);
});

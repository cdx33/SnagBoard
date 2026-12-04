import { z } from "zod";
import { postJson } from "@/lib/api-client";

/**
 * Browser → storage uploads (SPEC §3): ask `POST /api/uploads` for a short-lived signed PUT URL, then
 * send the file straight to the store (R2, or the local dev store), never through our functions
 * (Vercel's 4.5 MB body limit). The caller posts the returned public URL to our API afterwards.
 */

export const UPLOAD_URL_ENDPOINT = "/api/uploads";

export const uploadUrlRequestSchema = z.object({
  pathname: z.string().min(1).max(300),
  contentType: z.string().min(1).max(100),
  size: z.number().int().positive(),
  clientPayload: z.string().max(2000).nullable(),
});
export type UploadUrlRequest = z.infer<typeof uploadUrlRequestSchema>;

export interface UploadUrlResponse {
  /** Signed PUT URL. */
  url: string;
  /** Headers the PUT must carry exactly (they are part of the signature). */
  headers: Record<string, string>;
  /** Where the file can be read once uploaded. */
  publicUrl: string;
}

export class StorageUploadError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "StorageUploadError";
  }
}

/** Uploads one file; returns its public URL. */
export async function uploadToStorage(opts: {
  pathname: string;
  body: Blob;
  contentType: string;
  clientPayload: unknown;
  signal?: AbortSignal;
}): Promise<string> {
  const request: UploadUrlRequest = {
    pathname: opts.pathname,
    contentType: opts.contentType,
    size: opts.body.size,
    clientPayload: JSON.stringify(opts.clientPayload),
  };
  const target = await postJson<UploadUrlResponse>(UPLOAD_URL_ENDPOINT, request, { signal: opts.signal });
  const res = await fetch(target.url, { method: "PUT", headers: target.headers, body: opts.body, signal: opts.signal });
  if (!res.ok) {
    throw new StorageUploadError(
      res.status === 412 ? "A file with this name already exists. Try again." : `The upload failed (${res.status}). Try again.`,
      res.status,
    );
  }
  return target.publicUrl;
}

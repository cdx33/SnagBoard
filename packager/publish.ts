/** Publish a validated package to the Snagboard inbox (docs/PACKAGER.md "Publishing to the inbox"). */
import { PASSCODE_HEADER } from "@shared/constants";
import { INBOX_PREFIX, inboxInfoSchema, inboxZipPath, type InboxInfo } from "@shared/inbox-schema";
import type { Manifest } from "@shared/package-schema";
import type { Storage } from "../src/server/storage/types";

export function buildInboxInfo(manifest: Manifest, fileName: string, size: number, url: string): InboxInfo {
  return inboxInfoSchema.parse({
    packageId: manifest.packageId,
    name: `${manifest.source.figmaFileName} — ${manifest.source.rootNodeName}`,
    fileName,
    createdAt: manifest.createdAt,
    screens: manifest.screens.length,
    size,
    figmaUrl: manifest.source.figmaUrl,
    url,
  } satisfies InboxInfo);
}

export function importUrl(appUrl: string, packageId: string): string {
  return `${appUrl.replace(/\/+$/, "")}/import?inbox=${encodeURIComponent(packageId)}`;
}

/** Publishing failed; the message says what to fix. */
export class PublishError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PublishError";
  }
}

export interface PublishResult {
  info: InboxInfo;
  importUrl: string;
}

type Fetch = typeof fetch;

async function errorMessage(res: Response): Promise<string> {
  const data: unknown = await res.json().catch(() => null);
  if (typeof data === "object" && data !== null && "error" in data) {
    const message = (data as { error: { message?: unknown } }).error.message;
    if (typeof message === "string" && message) return message;
  }
  return `HTTP ${res.status}`;
}

/** Calls the app's inbox API; turns "can't connect", 401 and 429 into clear messages. */
async function callInbox(fetchImpl: Fetch, appUrl: string, passcode: string, init: { method: "GET" | "POST"; body?: unknown }) {
  const url = `${appUrl.replace(/\/+$/, "")}/api/inbox`;
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: init.method,
      headers: { [PASSCODE_HEADER]: passcode, ...(init.body === undefined ? {} : { "content-type": "application/json" }) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    const cause = err instanceof Error ? (err.cause instanceof Error ? err.cause.message : err.message) : String(err);
    throw new PublishError(`Can't reach Snagboard at ${appUrl} (${cause}). Check SNAGBOARD_URL and that the app is up.`);
  }
  if (res.status === 401) throw new PublishError(`Snagboard at ${appUrl} rejected TEAM_PASSCODE. Set the team passcode the app uses.`);
  if (res.status === 429) {
    throw new PublishError(`Snagboard at ${appUrl} is blocking passcode tries from here (too many wrong passcodes). Fix TEAM_PASSCODE and try again in 10 minutes.`);
  }
  if (!res.ok) throw new PublishError(`Snagboard at ${appUrl} refused the package: ${await errorMessage(res)}`);
  return res.json().catch(() => null) as Promise<unknown>;
}

/**
 * 1. Checks the app is reachable and accepts the passcode (before uploading anything).
 * 2. Uploads the zip to storage at `inbox/<packageId>/<fileName>`.
 * 3. Registers it with `POST /api/inbox`; if that fails, the uploaded zip is removed again.
 */
export async function publishToInbox(opts: {
  zip: Uint8Array;
  fileName: string;
  manifest: Manifest;
  storage: Storage;
  appUrl: string;
  passcode: string;
  fetch?: Fetch;
}): Promise<PublishResult> {
  const { manifest, fileName, zip, storage, appUrl, passcode } = opts;
  const fetchImpl = opts.fetch ?? fetch;

  const check = await callInbox(fetchImpl, appUrl, passcode, { method: "GET" });
  if (typeof check !== "object" || check === null || !Array.isArray((check as { packages?: unknown }).packages)) {
    throw new PublishError(`${appUrl} doesn't look like Snagboard (no inbox list at /api/inbox). Check SNAGBOARD_URL.`);
  }

  const key = inboxZipPath(manifest.packageId, fileName);
  await storage.put(key, zip, "application/zip");
  const info = buildInboxInfo(manifest, fileName, zip.byteLength, storage.publicUrl(key));
  try {
    await callInbox(fetchImpl, appUrl, passcode, { method: "POST", body: info });
  } catch (err) {
    await storage.deletePrefix(`${INBOX_PREFIX}${manifest.packageId}/`).catch(() => {});
    throw err;
  }
  return { info, importUrl: importUrl(appUrl, manifest.packageId) };
}

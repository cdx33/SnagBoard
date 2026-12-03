/** Upload a validated package to the Blob inbox (docs/PACKAGER.md "Publishing to the inbox"). */
import { put } from "@vercel/blob";
import { inboxInfoPath, inboxInfoSchema, inboxZipPath, type InboxInfo } from "@shared/inbox-schema";
import type { Manifest } from "@shared/package-schema";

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

export interface PublishResult {
  info: InboxInfo;
  importUrl: string | null;
}

export async function publishToInbox(opts: {
  zip: Buffer;
  fileName: string;
  manifest: Manifest;
  blobToken: string;
  appUrl: string | undefined;
}): Promise<PublishResult> {
  const { manifest, fileName, zip, blobToken } = opts;
  const uploaded = await put(inboxZipPath(manifest.packageId, fileName), zip, {
    access: "public",
    multipart: true,
    contentType: "application/zip",
    addRandomSuffix: false,
    token: blobToken,
  });
  const info = buildInboxInfo(manifest, fileName, zip.byteLength, uploaded.url);
  await put(inboxInfoPath(manifest.packageId), JSON.stringify(info, null, 2), {
    access: "public",
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: true,
    token: blobToken,
  });
  return { info, importUrl: opts.appUrl ? importUrl(opts.appUrl, manifest.packageId) : null };
}

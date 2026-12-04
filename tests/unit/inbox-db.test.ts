import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inboxZipPath, type InboxInfo } from "@shared/inbox-schema";
import { ApiError } from "@/server/http";
import { addInboxPackage, deleteInboxPackage, listInbox } from "@/server/services/inbox";
import { getStorage } from "@/server/storage";

/** Inbox in the database (B0R) against the dev database, with a throw-away local store. */
const hasDb = Boolean(process.env.DATABASE_URL && process.env.SESSION_SECRET && process.env.TEAM_PASSCODE);

describe.skipIf(!hasDb)("inbox (database)", () => {
  let dir: string;
  const stamp = Date.now();
  const older = `pkg_vitestinbox${stamp}a`;
  const newer = `pkg_vitestinbox${stamp}b`;
  const file = "sample-app-20261203-1200.snagpkg.zip";
  const zip = new Uint8Array([80, 75, 3, 4, 1, 2, 3]);

  const info = (packageId: string, createdAt: string): InboxInfo => ({
    packageId,
    name: "Vitest inbox (temporary)",
    fileName: file,
    createdAt,
    screens: 6,
    size: zip.byteLength,
    figmaUrl: "https://www.figma.com/design/TEST/",
    url: getStorage().publicUrl(inboxZipPath(packageId, file)),
  });

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "snag-inbox-"));
    process.env.STORAGE_DRIVER = "local";
    process.env.STORAGE_LOCAL_DIR = dir;
  });

  afterAll(async () => {
    await deleteInboxPackage(older).catch(() => {});
    await deleteInboxPackage(newer).catch(() => {});
    await rm(dir, { recursive: true, force: true });
  });

  it("refuses a package whose zip isn't stored here", async () => {
    const missing = addInboxPackage(info(older, "2026-12-01T10:00:00.000Z"));
    await expect(missing).rejects.toBeInstanceOf(ApiError);
    await expect(missing).rejects.toThrow(/Upload it first/);
    await expect(addInboxPackage({ ...info(older, "2026-12-01T10:00:00.000Z"), url: "https://evil.example.com/x.snagpkg.zip" })).rejects.toThrow(
      /must point to inbox\//,
    );
  });

  it("registers, lists newest first, replaces on re-publish and deletes files with the row", async () => {
    await getStorage().put(inboxZipPath(older, file), zip, "application/zip");
    await getStorage().put(inboxZipPath(newer, file), zip, "application/zip");
    await expect(addInboxPackage({ ...info(older, "2026-12-01T10:00:00.000Z"), size: 999 })).rejects.toThrow(/not 999/);

    await addInboxPackage(info(older, "2026-12-01T10:00:00.000Z"));
    await addInboxPackage(info(newer, "2026-12-02T10:00:00.000Z"));
    await addInboxPackage({ ...info(older, "2026-12-01T10:00:00.000Z"), name: "Renamed" });

    const mine = (await listInbox()).filter((p) => p.packageId === older || p.packageId === newer);
    expect(mine.map((p) => p.packageId)).toEqual([newer, older]);
    expect(mine[1]).toEqual({ ...info(older, "2026-12-01T10:00:00.000Z"), name: "Renamed" });

    expect(await deleteInboxPackage(older)).toBe(true);
    expect(await getStorage().head(inboxZipPath(older, file))).toBeNull();
    expect(await deleteInboxPackage(older)).toBe(false);
  });
});

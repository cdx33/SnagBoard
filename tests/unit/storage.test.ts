import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createStorage, storageConfigFromEnv } from "@/server/storage/create";
import { createLocalStorage, localPath } from "@/server/storage/local";
import { localUploadQuery, verifyLocalUpload } from "@/server/storage/local-signing";
import { createR2Storage, r2Endpoint } from "@/server/storage/r2";
import { isValidKey, joinPublicUrl, keyFromPublicUrl, type Storage } from "@/server/storage/types";

const SECRET = "s".repeat(32);

describe("storage keys and public URLs", () => {
  it("accepts our key shapes and rejects traversal", () => {
    expect(isValidKey("projects/0b6c/screens/101-530.webp")).toBe(true);
    expect(isValidKey("inbox/pkg_abc/app-20261203-1200.snagpkg.zip")).toBe(true);
    for (const bad of ["", "/abs", "a//b", "a/../b", "..", "a/./b", "a b", "a/b/", "a\\b"]) expect(isValidKey(bad)).toBe(false);
  });

  it("maps keys to URLs and back, only under the base", () => {
    const base = "https://pub-abc.r2.dev";
    const url = joinPublicUrl(base, "projects/p1/build/101-2-1.png");
    expect(url).toBe("https://pub-abc.r2.dev/projects/p1/build/101-2-1.png");
    expect(keyFromPublicUrl(base, url)).toBe("projects/p1/build/101-2-1.png");
    expect(keyFromPublicUrl("http://localhost:3000/api/storage/", "http://localhost:3000/api/storage/inbox/pkg_1/a.snagpkg.zip")).toBe(
      "inbox/pkg_1/a.snagpkg.zip",
    );
    for (const other of [
      "https://evil.example.com/projects/p1/x.png",
      "http://pub-abc.r2.dev/projects/p1/x.png",
      `${url}?x=1`,
      `${url}#x`,
      "https://pub-abc.r2.dev/projects/p1/a%2F..%2Fb.png",
      "not a url",
    ]) {
      expect(keyFromPublicUrl(base, other)).toBeNull();
    }
    expect(keyFromPublicUrl("http://localhost:3000/api/storage", "http://localhost:3000/api/storagex/a.png")).toBeNull();
  });
});

describe("local upload signatures", () => {
  const grant = { key: "projects/p1/thumbs/1-2.webp", contentType: "image/webp", size: 1200, overwrite: true, exp: 2_000_000_000 };

  it("verifies its own signature and rejects tampering or expiry", () => {
    const q = new URLSearchParams(localUploadQuery(SECRET, grant));
    expect(verifyLocalUpload(SECRET, grant.key, q, 1_000)).toEqual(grant);
    expect(verifyLocalUpload(SECRET, "projects/p1/thumbs/9-9.webp", q, 1_000)).toBeNull();
    expect(verifyLocalUpload("t".repeat(32), grant.key, q, 1_000)).toBeNull();
    expect(verifyLocalUpload(SECRET, grant.key, q, grant.exp * 1000 + 1)).toBeNull();
    for (const [name, value] of [["len", "99999999"], ["ct", "image/png"], ["ow", "0"], ["exp", "2000000001"]] as const) {
      const t = new URLSearchParams(q);
      t.set(name, value);
      expect(verifyLocalUpload(SECRET, grant.key, t, 1_000)).toBeNull();
    }
  });
});

describe("local driver", () => {
  let dir: string;
  let storage: Storage;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "snag-storage-"));
    storage = createLocalStorage({ driver: "local", dir, publicUrl: "http://localhost:3100/api/storage", signingSecret: SECRET });
  });
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("puts, heads and deletes by prefix", async () => {
    await storage.put("projects/p1/screens/1-1.webp", new Uint8Array([1, 2, 3]), "image/webp");
    await storage.put("projects/p1/thumbs/1-1.webp", new Uint8Array([4]), "image/webp");
    await storage.put("projects/p2/thumbs/1-1.webp", new Uint8Array([5]), "image/webp");
    expect(await storage.head("projects/p1/screens/1-1.webp")).toEqual({ size: 3 });
    expect(await storage.head("projects/p1/screens/missing.webp")).toBeNull();
    expect(await readFile(localPath(dir, "projects/p1/screens/1-1.webp"))).toEqual(Buffer.from([1, 2, 3]));

    expect(await storage.deletePrefix("projects/p1/")).toBe(2);
    expect(await storage.head("projects/p1/thumbs/1-1.webp")).toBeNull();
    expect(await storage.head("projects/p2/thumbs/1-1.webp")).toEqual({ size: 1 });
    expect(await storage.deletePrefix("projects/none/")).toBe(0);
    await expect(storage.deletePrefix("projects/p2")).rejects.toThrow();
  });

  it("copies a file inside the store, keeps the original, and reports a missing source", async () => {
    await storage.put("projects/c1/screens/1-1.webp", new Uint8Array([1, 2, 3]), "image/webp");
    expect(await storage.copy("projects/c1/screens/1-1.webp", "projects/c2/screens/1-1.webp")).toBe(true);
    expect(await storage.head("projects/c2/screens/1-1.webp")).toEqual({ size: 3 });
    await storage.deletePrefix("projects/c1/");
    expect(await storage.head("projects/c2/screens/1-1.webp")).toEqual({ size: 3 });
    expect(await storage.copy("projects/c1/screens/gone.webp", "projects/c3/screens/gone.webp")).toBe(false);
    expect(await storage.head("projects/c3/screens/gone.webp")).toBeNull();
  });

  it("never writes outside its folder", async () => {
    expect(() => localPath(dir, "../outside.txt")).toThrow();
    await expect(storage.put("a/../../x", new Uint8Array([1]), "text/plain")).rejects.toThrow();
  });

  it("presigns a PUT URL on its public base that its own verifier accepts", async () => {
    const signed = await storage.presignPut({ key: "projects/p1/build/101-2-1.png", contentType: "image/png", size: 10, overwrite: false });
    const url = new URL(signed.url);
    expect(`${url.origin}${url.pathname}`).toBe(storage.publicUrl("projects/p1/build/101-2-1.png"));
    expect(signed.headers).toEqual({ "content-type": "image/png" });
    expect(verifyLocalUpload(SECRET, "projects/p1/build/101-2-1.png", url.searchParams)).toMatchObject({ size: 10, overwrite: false });
    expect(storage.keyFromUrl(storage.publicUrl("inbox/pkg_1/a.snagpkg.zip"))).toBe("inbox/pkg_1/a.snagpkg.zip");
  });
});

describe("R2 driver (offline)", () => {
  const storage = createR2Storage({
    driver: "r2",
    accountId: "acc123",
    accessKeyId: "AKID",
    secretAccessKey: "SECRET",
    bucket: "snagboard",
    publicUrl: "https://files.example.com",
  });

  it("presigns a path-style PUT that binds type and size, without checksum params", async () => {
    const signed = await storage.presignPut({ key: "projects/p1/screens/1-1.webp", contentType: "image/webp", size: 1234, overwrite: true });
    const url = new URL(signed.url);
    expect(url.host).toBe("acc123.r2.cloudflarestorage.com");
    expect(url.pathname).toBe("/snagboard/projects/p1/screens/1-1.webp");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;content-type;host");
    expect(Number(url.searchParams.get("X-Amz-Expires"))).toBe(600);
    expect([...url.searchParams.keys()].some((k) => /checksum/i.test(k))).toBe(false);
    expect(signed.headers).toEqual({ "content-type": "image/webp" });
  });

  it("adds If-None-Match for files that must not be overwritten", async () => {
    const signed = await storage.presignPut({ key: "projects/p1/build/101-2-1.png", contentType: "image/png", size: 10, overwrite: false });
    expect(new URL(signed.url).searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;content-type;host;if-none-match");
    expect(signed.headers).toEqual({ "content-type": "image/png", "if-none-match": "*" });
  });

  it("copies server-side with CopyObject (no download) and reports a missing source", async () => {
    const sent: { input: Record<string, unknown> }[] = [];
    const send = vi.fn(async (command: { input: Record<string, unknown> }) => {
      sent.push(command);
      if (command.input.Key === "projects/b/missing.webp") throw Object.assign(new Error("nope"), { name: "NoSuchKey" });
      return {};
    });
    const fake = createR2Storage({ driver: "r2", accountId: "a", accessKeyId: "k", secretAccessKey: "s", bucket: "snagboard", publicUrl: "https://files.example.com" }, { send } as never);
    expect(await fake.copy("projects/a/screens/1-1.webp", "projects/b/screens/1-1.webp")).toBe(true);
    expect(sent[0]!.input).toMatchObject({ Bucket: "snagboard", Key: "projects/b/screens/1-1.webp", CopySource: "snagboard/projects/a/screens/1-1.webp", MetadataDirective: "COPY" });
  });

  it("presigns against the jurisdiction endpoint when one is set", async () => {
    const eu = createR2Storage({
      driver: "r2",
      accountId: "acc123",
      accessKeyId: "AKID",
      secretAccessKey: "SECRET",
      bucket: "snagboard",
      jurisdiction: "eu",
      publicUrl: "https://files.example.com",
    });
    const signed = await eu.presignPut({ key: "projects/p1/screens/1-1.webp", contentType: "image/webp", size: 1, overwrite: true });
    expect(new URL(signed.url).host).toBe("acc123.eu.r2.cloudflarestorage.com");
    expect(r2Endpoint("acc123")).toBe("https://acc123.r2.cloudflarestorage.com");
    expect(r2Endpoint("acc123", "fedramp")).toBe("https://acc123.fedramp.r2.cloudflarestorage.com");
  });

  it("uses R2_PUBLIC_URL for reads", () => {
    expect(storage.publicUrl("inbox/pkg_1/a.snagpkg.zip")).toBe("https://files.example.com/inbox/pkg_1/a.snagpkg.zip");
    expect(storage.keyFromUrl("https://acc123.r2.cloudflarestorage.com/snagboard/inbox/pkg_1/a.snagpkg.zip")).toBeNull();
  });
});

describe("storage config from env", () => {
  it("builds the local driver with defaults and the R2 driver from R2_* vars", () => {
    const local = storageConfigFromEnv({ STORAGE_DRIVER: "local" }, SECRET);
    expect(local).toMatchObject({ driver: "local", publicUrl: "http://localhost:3000/api/storage", signingSecret: SECRET });
    expect(local.driver === "local" && local.dir.endsWith(".storage")).toBe(true);
    const r2 = storageConfigFromEnv({
      STORAGE_DRIVER: "r2",
      R2_ACCOUNT_ID: "a",
      R2_ACCESS_KEY_ID: "k",
      R2_SECRET_ACCESS_KEY: "s",
      R2_BUCKET: "b",
      R2_PUBLIC_URL: "https://pub.r2.dev",
    });
    expect(createStorage(r2).driver).toBe("r2");
    expect(r2).not.toHaveProperty("jurisdiction");
    const eu = storageConfigFromEnv({
      STORAGE_DRIVER: "r2",
      R2_ACCOUNT_ID: "a",
      R2_ACCESS_KEY_ID: "k",
      R2_SECRET_ACCESS_KEY: "s",
      R2_BUCKET: "b",
      R2_JURISDICTION: "eu",
      R2_PUBLIC_URL: "https://pub.r2.dev",
    });
    expect(eu).toMatchObject({ driver: "r2", jurisdiction: "eu" });
    expect(() => storageConfigFromEnv({ STORAGE_DRIVER: "r2" })).toThrow();
  });
});

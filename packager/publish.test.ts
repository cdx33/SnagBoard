import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PASSCODE_HEADER } from "@shared/constants";
import { inboxInfoSchema } from "@shared/inbox-schema";
import type { Manifest } from "@shared/package-schema";
import { createLocalStorage } from "../src/server/storage/local";
import type { Storage } from "../src/server/storage/types";
import { publishToInbox, PublishError } from "./publish";
import { buildSample } from "./sample";

const APP = "https://snag.example.com";
const FILE = "sample-app-20261203-1200.snagpkg.zip";

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };

/** A fake app: answers GET/POST /api/inbox with the given responses. */
function fakeFetch(responses: { get?: Response | Error; post?: Response | Error }, calls: Call[]): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({
      url: String(input),
      method,
      headers: init?.headers as Record<string, string>,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    const r = method === "GET" ? responses.get : responses.post;
    if (!r) throw new Error("unexpected call");
    if (r instanceof Error) throw r;
    return r;
  }) as typeof fetch;
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("publishToInbox", () => {
  let dir: string;
  let storage: Storage;
  let manifest: Manifest;
  let zip: Uint8Array;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "snag-publish-"));
    storage = createLocalStorage({ driver: "local", dir, publicUrl: "http://localhost:3000/api/storage" });
    const sample = await buildSample();
    manifest = sample.manifest;
    zip = sample.zip;
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  const key = () => `inbox/${manifest.packageId}/${FILE}`;

  it("checks the app, uploads the zip, then registers it with the passcode", async () => {
    const calls: Call[] = [];
    const fetch = fakeFetch({ get: json(200, { packages: [] }), post: json(201, { package: {} }) }, calls);
    const result = await publishToInbox({ zip, fileName: FILE, manifest, storage, appUrl: `${APP}/`, passcode: "letmein", fetch });

    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`GET ${APP}/api/inbox`, `POST ${APP}/api/inbox`]);
    expect(calls.every((c) => c.headers[PASSCODE_HEADER] === "letmein")).toBe(true);
    expect(inboxInfoSchema.parse(calls[1]!.body)).toEqual(result.info);
    expect(result.info.url).toBe(`http://localhost:3000/api/storage/${key()}`);
    expect(result.info.size).toBe(zip.byteLength);
    expect(await storage.head(key())).toEqual({ size: zip.byteLength });
    expect(result.importUrl).toBe(`${APP}/import?inbox=${manifest.packageId}`);
  });

  it("fails clearly when the app can't be reached, before uploading", async () => {
    const fetch = fakeFetch({ get: new TypeError("fetch failed", { cause: new Error("getaddrinfo ENOTFOUND snag.example.com") }) }, []);
    const run = publishToInbox({ zip, fileName: FILE, manifest, storage, appUrl: APP, passcode: "x", fetch });
    await expect(run).rejects.toThrow(PublishError);
    await expect(run).rejects.toThrow(/Can't reach Snagboard at https:\/\/snag\.example\.com \(getaddrinfo ENOTFOUND/);
    expect(await storage.head(key())).toBeNull();
  });

  it("fails clearly on a rejected passcode, a lockout or a URL that isn't Snagboard", async () => {
    const attempt = (get: Response) => publishToInbox({ zip, fileName: FILE, manifest, storage, appUrl: APP, passcode: "x", fetch: fakeFetch({ get }, []) });
    await expect(attempt(json(401, { error: { code: "unauthorized", message: "Wrong passcode." } }))).rejects.toThrow(/rejected TEAM_PASSCODE/);
    await expect(attempt(json(429, { error: { code: "rate_limited" } }))).rejects.toThrow(/10 minutes/);
    await expect(attempt(new Response("<html></html>", { status: 200 }))).rejects.toThrow(/doesn't look like Snagboard/);
    expect(await storage.head(key())).toBeNull();
  });

  it("removes the uploaded zip when registering fails", async () => {
    const fetch = fakeFetch(
      { get: json(200, { packages: [] }), post: json(422, { error: { code: "unprocessable", message: "The package zip isn't in storage." } }) },
      [],
    );
    await expect(publishToInbox({ zip, fileName: FILE, manifest, storage, appUrl: APP, passcode: "x", fetch })).rejects.toThrow(
      /refused the package: The package zip isn't in storage/,
    );
    expect(await storage.head(key())).toBeNull();
  });
});

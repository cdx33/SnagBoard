import { describe, expect, it } from "vitest";
import { z } from "zod";
import { assertSameOrigin } from "@/server/auth/request";
import { parseJson, readJsonLimited } from "@/server/http";

/** SPEC §12: 413 for oversized bodies, 400 for bad JSON; SPEC §2: same-origin check on writes. */

const post = (body: BodyInit | null, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/x", { method: "POST", body, headers, ...(body instanceof ReadableStream ? { duplex: "half" } : {}) } as RequestInit);

function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      c.close();
    },
  });
}

describe("readJsonLimited / parseJson", () => {
  it("parses a small JSON body", async () => {
    expect(await readJsonLimited(post(JSON.stringify({ a: 1 })), 100)).toEqual({ a: 1 });
  });

  it("rejects a declared Content-Length over the limit with 413", async () => {
    await expect(readJsonLimited(post("{}", { "content-length": "5000" }), 100)).rejects.toMatchObject({ code: "payload_too_large" });
  });

  it("counts the bytes actually read, so a chunked body without Content-Length can't skip the limit", async () => {
    const body = streamOf(['{"a":"', "x".repeat(80), "y".repeat(80), '"}']);
    await expect(readJsonLimited(post(body), 100)).rejects.toMatchObject({ code: "payload_too_large" });
  });

  it("returns undefined for an empty body; parseJson then says the body must be JSON", async () => {
    expect(await readJsonLimited(post(null), 100)).toBeUndefined();
    await expect(parseJson(post(null), z.object({ a: z.number() }))).rejects.toMatchObject({ code: "bad_request", message: "Request body must be JSON." });
    expect(await parseJson(post(null), z.object({ a: z.number() }).optional())).toBeUndefined();
  });

  it("400 for malformed JSON and a readable zod message with the field path", async () => {
    await expect(readJsonLimited(post("{nope"), 100)).rejects.toMatchObject({ code: "bad_request" });
    await expect(parseJson(post(JSON.stringify({ a: "x" })), z.object({ a: z.number() }))).rejects.toMatchObject({
      code: "bad_request",
      message: expect.stringMatching(/^a: /),
    });
  });

  it("the default limit is 64 KB", async () => {
    const big = JSON.stringify({ a: "x".repeat(70 * 1024) });
    await expect(parseJson(post(big), z.object({ a: z.string() }))).rejects.toMatchObject({ code: "payload_too_large" });
    await expect(parseJson(post(big), z.object({ a: z.string() }), 1024 * 1024)).resolves.toMatchObject({ a: expect.any(String) });
  });
});

describe("assertSameOrigin", () => {
  const req = (headers: Record<string, string>) => new Request("http://localhost/api/x", { method: "POST", headers });

  it("accepts an Origin that matches the host (or the forwarded host behind a proxy)", () => {
    expect(() => assertSameOrigin(req({ origin: "http://localhost:3000", host: "localhost:3000" }))).not.toThrow();
    expect(() =>
      assertSameOrigin(req({ origin: "https://snag.example.com", host: "internal:3000", "x-forwarded-host": "snag.example.com" })),
    ).not.toThrow();
  });

  it("blocks a missing, malformed or foreign Origin with 403", () => {
    const cases: Record<string, string>[] = [
      { host: "localhost:3000" },
      { origin: "null", host: "localhost:3000" },
      { origin: "https://evil.example", host: "localhost:3000" },
      { origin: "http://localhost:3001", host: "localhost:3000" },
    ];
    for (const headers of cases) {
      expect(() => assertSameOrigin(req(headers))).toThrow(expect.objectContaining({ code: "forbidden" }));
    }
  });
});

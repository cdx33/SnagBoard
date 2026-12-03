import { describe, expect, it } from "vitest";
import { FigmaClient, FigmaError } from "./figma-client";

function fakeFetch(responses: Response[]) {
  const calls: { url: string; token?: string }[] = [];
  const impl = async (url: string, init?: RequestInit) => {
    calls.push({ url, token: (init?.headers as Record<string, string> | undefined)?.["X-Figma-Token"] });
    const next = responses.shift();
    if (!next) throw new Error("no more responses");
    return next;
  };
  return { impl, calls };
}

describe("FigmaClient", () => {
  it("retries 429 with Retry-After, then succeeds", async () => {
    const waits: number[] = [];
    const { impl, calls } = fakeFetch([
      new Response("slow down", { status: 429, headers: { "retry-after": "2" } }),
      new Response("oops", { status: 502 }),
      Response.json({ handle: "Designer" }),
    ]);
    const client = new FigmaClient({ token: "t0k", fileKey: "F", fetchImpl: impl, sleep: async (ms) => void waits.push(ms) });
    expect(await client.me()).toBe("Designer");
    expect(waits).toEqual([2000, 2000]);
    expect(calls).toHaveLength(3);
    expect(calls[0]).toMatchObject({ url: "https://api.figma.com/v1/me", token: "t0k" });
  });

  it("gives a clear message on 403 without retrying", async () => {
    const { impl, calls } = fakeFetch([new Response("forbidden", { status: 403 })]);
    const client = new FigmaClient({ token: "t", fileKey: "F", fetchImpl: impl, sleep: async () => {} });
    await expect(client.me()).rejects.toThrow(/no access to this file/);
    expect(calls).toHaveLength(1);
  });

  it("stops after 5 tries", async () => {
    const { impl } = fakeFetch(Array.from({ length: 5 }, () => new Response("", { status: 500 })));
    const client = new FigmaClient({ token: "t", fileKey: "F", fetchImpl: impl, sleep: async () => {} });
    await expect(client.me()).rejects.toThrow(FigmaError);
  });

  it("requires a token", () => {
    expect(() => new FigmaClient({ token: "", fileKey: "F" })).toThrow(/FIGMA_TOKEN is not set/);
  });
});

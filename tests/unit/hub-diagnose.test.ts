import { afterEach, describe, expect, it, vi } from "vitest";
import { robotsTxt } from "@/lib/hub/robots";
import { testHub } from "@/server/hub/diagnose";

const ORIGIN = "https://snag.example";
const HUB = `${ORIGIN}/c/ABCDEFGHJKMNPQRS/index.md`;
const md = (body = "# Index") => new Response(body, { headers: { "content-type": "text/markdown; charset=utf-8" } });

function serve(routes: Record<string, () => Response>) {
  const calls: { url: string; ua: string | null }[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url, ua: new Headers(init?.headers).get("user-agent") });
    const r = routes[new URL(url).pathname];
    return r ? r() : new Response("nope", { status: 404 });
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("Test hub", () => {
  it("passes with our robots.txt, and sends a non-browser Claude-User agent", async () => {
    const calls = serve({
      "/robots.txt": () => new Response(robotsTxt()),
      "/c/ABCDEFGHJKMNPQRS/index.md": () => md("x".repeat(400)),
      "/c/ABCDEFGHJKMNPQRS/index.json": () => Response.json({ data: { headline: { all: { open: 3 } } } }),
    });
    const r = await testHub(ORIGIN, HUB);
    expect(r.ok).toBe(true);
    expect(r.message).toContain("Reachable as Claude-User");
    expect(r.message).toContain("100 tokens");
    expect(r.message).toContain("3 open issues");
    expect(calls.every((c) => c.ua?.includes("Claude-User") && !/Chrome|Safari\/\d/.test(c.ua))).toBe(true);
  });

  it("fails when robots.txt disallows everything", async () => {
    serve({ "/robots.txt": () => new Response("User-agent: *\nDisallow: /"), "/c/ABCDEFGHJKMNPQRS/index.md": () => md() });
    const r = await testHub(ORIGIN, HUB);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/robots\.txt blocks Claude-User/);
  });

  it("fails with a clear message when a Vercel bot rule challenges the request", async () => {
    serve({
      "/robots.txt": () => new Response(robotsTxt()),
      "/c/ABCDEFGHJKMNPQRS/index.md": () => new Response("<html>Vercel Security Checkpoint</html>", { status: 403, headers: { "content-type": "text/html", "x-vercel-mitigated": "challenge" } }),
    });
    const r = await testHub(ORIGIN, HUB);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/bot rule.*Firewall/);
  });

  it("explains protected previews, an off hub and a web page answer", async () => {
    serve({ "/robots.txt": () => new Response(robotsTxt()), "/c/ABCDEFGHJKMNPQRS/index.md": () => new Response("auth", { status: 401 }) });
    expect((await testHub(ORIGIN, HUB)).message).toMatch(/Deployment Protection/);
    serve({ "/robots.txt": () => new Response(robotsTxt()) });
    expect((await testHub(ORIGIN, HUB)).message).toMatch(/off or the link is old/);
    serve({ "/robots.txt": () => new Response(robotsTxt()), "/c/ABCDEFGHJKMNPQRS/index.md": () => new Response("<html></html>", { headers: { "content-type": "text/html" } }) });
    expect((await testHub(ORIGIN, HUB)).message).toMatch(/not Markdown/);
  });
});

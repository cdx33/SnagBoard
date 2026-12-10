import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import { AI_USER_AGENTS, robotsAllows, robotsTxt } from "@/lib/hub/robots";

describe("robots.txt rules", () => {
  const txt = robotsTxt();

  it("renders the user-initiated fetchers with /c/ allowed, then everyone else disallowed", () => {
    expect(txt).toBe(
      ["User-Agent: Claude-User", "User-Agent: ChatGPT-User", "User-Agent: Perplexity-User", "Allow: /c/", "Disallow: /", "", "User-Agent: *", "Disallow: /", ""].join("\n"),
    );
  });

  it("the Next route serves the same rules", () => {
    expect(robots().rules).toEqual([
      { userAgent: [...AI_USER_AGENTS], allow: ["/c/"], disallow: ["/"] },
      { userAgent: ["*"], disallow: ["/"] },
    ]);
  });

  it.each(["Claude-User", "ChatGPT-User", "Perplexity-User", "claude-user"])("%s may fetch the hub but nothing else", (ua) => {
    expect(robotsAllows(txt, ua, "/c/ABCDEFGHJKMNPQRS/index.md")).toBe(true);
    expect(robotsAllows(txt, ua, "/c/key/issue/12.md")).toBe(true);
    expect(robotsAllows(txt, ua, "/p/abcdefghjkmn/dashboard")).toBe(false);
    expect(robotsAllows(txt, ua, "/api/p/x")).toBe(false);
    expect(robotsAllows(txt, ua, "/")).toBe(false);
  });

  it.each(["Googlebot", "ClaudeBot", "GPTBot", "SomethingElse"])("%s (crawlers) may fetch nothing, hub included", (ua) => {
    expect(robotsAllows(txt, ua, "/c/key/index.md")).toBe(false);
    expect(robotsAllows(txt, ua, "/")).toBe(false);
  });

  it("evaluator: longest match wins, Allow wins a tie, no rules means allowed, wildcards and $", () => {
    expect(robotsAllows("User-agent: *\nDisallow: /", "Claude-User", "/c/x")).toBe(false);
    expect(robotsAllows("User-agent: *\nAllow: /c/\nDisallow: /", "x", "/c/x")).toBe(true);
    expect(robotsAllows("User-agent: *\nAllow: /a\nDisallow: /a", "x", "/a")).toBe(true);
    expect(robotsAllows("", "Claude-User", "/c/x")).toBe(true);
    expect(robotsAllows("User-agent: *\nDisallow: /*.json$", "x", "/c/k/data.json")).toBe(false);
    expect(robotsAllows("User-agent: *\nDisallow: /*.json$", "x", "/c/k/data.md")).toBe(true);
  });
});

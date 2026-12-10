/**
 * robots.txt rules (SPEC §9.3). Everything is closed to crawlers; the Claude hub `/c/` is open to the user-initiated AI
 * fetchers (they honour robots.txt, and fetch only when a person asks). The key in the URL is the access control.
 * Pages stay `noindex` via X-Robots-Tag, which stops indexing, not fetching.
 */

/** User-initiated fetchers: a person asked their assistant to open this link. */
export const AI_USER_AGENTS = ["Claude-User", "ChatGPT-User", "Perplexity-User"] as const;

/** The user-agent product token and header Test hub uses to act like Claude's fetcher. */
export const CLAUDE_USER_TOKEN = "Claude-User";
export const CLAUDE_USER_HEADER = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)";

export const HUB_PATH_PREFIX = "/c/";

export interface RobotsRule {
  userAgent: string[];
  allow?: string[];
  disallow: string[];
}

export const ROBOTS_RULES: RobotsRule[] = [
  { userAgent: [...AI_USER_AGENTS], allow: [HUB_PATH_PREFIX], disallow: ["/"] },
  { userAgent: ["*"], disallow: ["/"] },
];

export function robotsTxt(rules: RobotsRule[] = ROBOTS_RULES): string {
  return (
    rules
      .map((r) => [...r.userAgent.map((u) => `User-Agent: ${u}`), ...(r.allow ?? []).map((p) => `Allow: ${p}`), ...r.disallow.map((p) => `Disallow: ${p}`)].join("\n"))
      .join("\n\n") + "\n"
  );
}

interface Group {
  agents: string[];
  rules: { allow: boolean; pattern: string }[];
}

function parse(txt: string): Group[] {
  const groups: Group[] = [];
  let current: Group | null = null;
  let inAgents = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const i = line.indexOf(":");
    if (i < 0) continue;
    const field = line.slice(0, i).trim().toLowerCase();
    const value = line.slice(i + 1).trim();
    if (field === "user-agent") {
      if (!current || !inAgents) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      inAgents = true;
    } else if ((field === "allow" || field === "disallow") && current) {
      inAgents = false;
      if (value) current.rules.push({ allow: field === "allow", pattern: value });
    } else {
      inAgents = false;
    }
  }
  return groups;
}

function matches(pattern: string, path: string): boolean {
  const re = pattern
    .replace(/[.+?^${}()|[\]\\]/g, (c) => (c === "$" ? "$" : `\\${c}`))
    .replace(/\*/g, ".*");
  return new RegExp(`^${re}`).test(path);
}

/**
 * Whether `userAgent` (a product token, e.g. `Claude-User`) may fetch `path` under `txt`. Google semantics: the group
 * that names the agent wins over `*`; the longest matching pattern wins; Allow wins a tie; no match means allowed.
 */
export function robotsAllows(txt: string, userAgent: string, path: string): boolean {
  const groups = parse(txt);
  const token = userAgent.toLowerCase();
  const named = groups.filter((g) => g.agents.includes(token));
  const chosen = named.length ? named : groups.filter((g) => g.agents.includes("*"));
  let best: { allow: boolean; len: number } | null = null;
  for (const g of chosen) {
    for (const r of g.rules) {
      if (!matches(r.pattern, path)) continue;
      const len = r.pattern.length;
      if (!best || len > best.len || (len === best.len && r.allow && !best.allow)) best = { allow: r.allow, len };
    }
  }
  return best ? best.allow : true;
}

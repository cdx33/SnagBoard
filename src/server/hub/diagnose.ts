import { CLAUDE_USER_HEADER, CLAUDE_USER_TOKEN, robotsAllows } from "@/lib/hub/robots";

/**
 * "Test hub" (SPEC §8.7): load the hub the way Claude's fetcher does, from the server (a browser can't change its
 * user agent or skip cookies): check robots.txt for Claude-User, then fetch the index with a non-browser user agent.
 */

export interface HubTest {
  ok: boolean;
  message: string;
}

const HEADERS = { "user-agent": CLAUDE_USER_HEADER, accept: "text/markdown, text/plain, */*" };
const TIMEOUT_MS = 8000;

async function get(url: string): Promise<Response> {
  return fetch(url, { headers: HEADERS, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
}

/** A Vercel Firewall / bot protection answer, not ours: it sets x-vercel-mitigated or serves a checkpoint page. */
function isBotChallenge(res: Response, body: string): boolean {
  if (res.headers.has("x-vercel-mitigated") || res.headers.has("x-vercel-challenge-token")) return true;
  return (res.status === 403 || res.status === 429 || res.status === 503) && /text\/html/.test(res.headers.get("content-type") ?? "") && /vercel|checkpoint|challenge|captcha/i.test(body);
}

export async function testHub(origin: string, hubUrl: string): Promise<HubTest> {
  const path = new URL(hubUrl).pathname;
  try {
    const robots = await get(`${origin}/robots.txt`);
    if (robots.ok) {
      if (!robotsAllows(await robots.text(), CLAUDE_USER_TOKEN, path)) {
        return { ok: false, message: `robots.txt blocks ${CLAUDE_USER_TOKEN} from the hub, so Claude refuses to fetch it. The hub path /c/ must be allowed for ${CLAUDE_USER_TOKEN}.` };
      }
    } else if (robots.status !== 404) {
      return { ok: false, message: `robots.txt answers HTTP ${robots.status} for ${CLAUDE_USER_TOKEN}; Claude may refuse to fetch the hub.` };
    }

    const md = await get(hubUrl);
    const text = await md.text();
    if (isBotChallenge(md, text)) {
      return { ok: false, message: "A bot rule (Vercel Firewall / Attack Challenge Mode) blocks non-browser requests to the hub, so Claude can't read it. In Vercel → Firewall, turn off the challenge for /c/* or allow Claude-User." };
    }
    if (md.status === 401) return { ok: false, message: "Blocked by Vercel Deployment Protection. Use the production address, not a protected preview." };
    if (md.status === 404) return { ok: false, message: "Not reachable: the hub is off or the link is old." };
    if (md.status >= 300 && md.status < 400) return { ok: false, message: `The hub redirects (HTTP ${md.status}); Claude may not follow it. Check the domain setup.` };
    if (!md.ok) return { ok: false, message: `Not reachable (HTTP ${md.status}).` };
    if (!/text\/markdown|text\/plain/.test(md.headers.get("content-type") ?? "")) {
      return { ok: false, message: "The hub answered with a web page, not Markdown. Something in front of the app is changing the response." };
    }

    const json = await get(hubUrl.replace(/\.md$/, ".json"))
      .then((r) => (r.ok ? (r.json() as Promise<{ data?: { headline?: { all?: { open?: number } } } }>) : null))
      .catch(() => null);
    const open = json?.data?.headline?.all?.open;
    const tokens = Math.ceil(text.length / 4);
    return { ok: true, message: `Reachable as ${CLAUDE_USER_TOKEN} · robots.txt allows it · index ≈ ${tokens.toLocaleString("en-US")} tokens · ${open ?? "?"} open issue${open === 1 ? "" : "s"}` };
  } catch {
    return { ok: false, message: "Not reachable from the server. Check that the app address is public." };
  }
}

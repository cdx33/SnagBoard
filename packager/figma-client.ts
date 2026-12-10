/**
 * Minimal Figma REST client: token header, retries with backoff (429/5xx/network, Retry-After),
 * friendly errors, and a disk cache per file version so a failed build resumes.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { FigmaComment, FigmaNodesResponse } from "./figma-types";

const API = "https://api.figma.com";
const MAX_TRIES = 5;
const MAX_RETRY_AFTER_S = 120;

export class FigmaError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
  }
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface FigmaClientOptions {
  token: string;
  fileKey: string;
  /** e.g. `.packager-cache` — files go to `<cacheRoot>/<fileKey>/<version>/`. Omit to disable caching. */
  cacheRoot?: string;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  log?: (message: string) => void;
}

export function friendlyStatus(status: number, what: string): string | null {
  if (status === 401) return "FIGMA_TOKEN is invalid or expired. Create a new one (Figma → Settings → Security → Personal access tokens, scope File content: Read-only).";
  if (status === 403) return "The Figma token has no access to this file. Open the file with the account that made the token, or ask for access.";
  if (status === 404) return `Figma says ${what} was not found — check the link.`;
  return null;
}

/** Delay before try `attempt` (1-based retry count). Retry-After wins when present. */
export function retryDelayMs(attempt: number, retryAfter: string | null): number {
  const seconds = retryAfter !== null ? Number(retryAfter) : NaN;
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  return Math.min(30_000, 1000 * 2 ** (attempt - 1));
}

export class FigmaClient {
  private version: string | null = null;
  private readonly fetchImpl: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly log: (message: string) => void;

  constructor(private readonly opts: FigmaClientOptions) {
    if (!opts.token) throw new FigmaError("FIGMA_TOKEN is not set. Add it to .env.local (local) or the session's environment variables (cloud).");
    this.fetchImpl = opts.fetchImpl ?? ((url, init) => fetch(url, init));
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.log = opts.log ?? (() => {});
  }

  /** Enable the disk cache for this file version (call after reading `version` from a fresh response). */
  useVersion(version: string): void {
    this.version = version;
  }

  private cacheDir(): string | null {
    if (!this.opts.cacheRoot || !this.version) return null;
    return join(this.opts.cacheRoot, this.opts.fileKey, this.version.replace(/[^\w.-]/g, "_"));
  }

  private async cached<T extends Buffer | object>(name: string, load: () => Promise<T>, binary: boolean): Promise<T> {
    const dir = this.cacheDir();
    if (!dir) return load();
    const file = join(dir, name);
    try {
      const data = await readFile(file);
      return (binary ? data : JSON.parse(data.toString("utf8"))) as T;
    } catch {
      // not cached yet
    }
    const value = await load();
    await mkdir(join(file, ".."), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, binary ? (value as Buffer) : JSON.stringify(value));
    await rename(tmp, file);
    return value;
  }

  private async request(url: string, what: string, timeoutMs: number, auth: boolean): Promise<Response> {
    let lastError = "";
    for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
      let res: Response;
      try {
        res = await this.fetchImpl(url, {
          headers: auth ? { "X-Figma-Token": this.opts.token } : {},
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        if (attempt < MAX_TRIES) {
          const wait = retryDelayMs(attempt, null);
          this.log(`  ${what}: ${lastError} — retrying in ${Math.round(wait / 1000)} s`);
          await this.sleep(wait);
          continue;
        }
        break;
      }
      if (res.ok) return res;
      const friendly = friendlyStatus(res.status, what);
      if (friendly) throw new FigmaError(friendly, res.status);
      if (res.status === 429 || res.status >= 500) {
        lastError = `HTTP ${res.status}`;
        const wait = retryDelayMs(attempt, res.headers.get("retry-after"));
        if (wait > MAX_RETRY_AFTER_S * 1000) {
          throw new FigmaError(`Figma rate limit: it asks to wait ${Math.round(wait / 60000)} min. Try again later.`, 429);
        }
        if (attempt < MAX_TRIES) {
          this.log(`  ${what}: ${lastError} — retrying in ${Math.round(wait / 1000)} s`);
          await this.sleep(wait);
          continue;
        }
        break;
      }
      const body = await res.text().catch(() => "");
      throw new FigmaError(`Figma error ${res.status} for ${what}: ${body.slice(0, 200)}`, res.status);
    }
    throw new FigmaError(`Could not reach Figma for ${what} after ${MAX_TRIES} tries (${lastError}).`);
  }

  private async getJson<T>(path: string, what: string): Promise<T> {
    const res = await this.request(`${API}${path}`, what, 120_000, true);
    return (await res.json()) as T;
  }

  /** Checks the token. Returns the account handle (never the token). */
  async me(): Promise<string> {
    const me = await this.getJson<{ handle?: string; email?: string }>("/v1/me", "your account");
    return me.handle ?? "unknown";
  }

  /** Pages of the file (used when the link has no node-id). */
  async pages(): Promise<{ id: string; name: string }[]> {
    const file = await this.getJson<{ document: { children: { id: string; name: string; type: string }[] } }>(
      `/v1/files/${this.opts.fileKey}?depth=1`,
      "the file",
    );
    return file.document.children.filter((c) => c.type === "CANVAS").map(({ id, name }) => ({ id, name }));
  }

  /** `GET /v1/files/<key>/nodes`. Cached when a version is set. */
  async nodes(ids: string[], depth?: number): Promise<FigmaNodesResponse> {
    const query = `ids=${ids.map(encodeURIComponent).join(",")}${depth ? `&depth=${depth}` : ""}`;
    const what = ids.length === 1 ? `node ${ids[0]}` : `${ids.length} nodes`;
    const load = async () => {
      const res = await this.getJson<FigmaNodesResponse>(`/v1/files/${this.opts.fileKey}/nodes?${query}`, what);
      const missing = ids.filter((id) => !res.nodes?.[id]);
      if (missing.length > 0) throw new FigmaError(`Figma says node ${missing.join(", ")} was not found — check the link.`, 404);
      return res;
    };
    const hash = createHash("sha1").update(query).digest("hex").slice(0, 16);
    return this.cached(`nodes-${hash}.json`, load, false);
  }

  /**
   * `GET /v1/files/<key>/comments?as_md=true` (needs scope `file_comments:read`). Not cached: comments change without
   * a new file version.
   */
  async comments(): Promise<FigmaComment[]> {
    const res = await this.getJson<{ comments?: FigmaComment[] }>(`/v1/files/${this.opts.fileKey}/comments?as_md=true`, "the comments");
    return res.comments ?? [];
  }

  /** `GET /v1/images` → id → URL (null when Figma could not render it). Not cached: URLs expire. */
  async imageUrls(ids: string[], scale: number): Promise<Record<string, string | null>> {
    const res = await this.getJson<{ err: string | null; images: Record<string, string | null> }>(
      `/v1/images/${this.opts.fileKey}?ids=${ids.map(encodeURIComponent).join(",")}&format=png&scale=${scale}&use_absolute_bounds=true`,
      `images for ${ids.length} screens`,
    );
    if (res.err) throw new FigmaError(`Figma could not render images: ${res.err}`);
    return res.images ?? {};
  }

  /** Download a rendered image (no token: it is a signed URL). */
  async download(url: string, what: string): Promise<Buffer> {
    const res = await this.request(url, what, 180_000, false);
    return Buffer.from(await res.arrayBuffer());
  }

  /** Cached PNG for a node at a scale, or null if not cached. */
  async cachedPng(nodeId: string, scale: number): Promise<Buffer | null> {
    const dir = this.cacheDir();
    if (!dir) return null;
    return readFile(join(dir, "png", `${nodeId.replace(":", "-")}@${scale}x.png`)).catch(() => null);
  }

  async storePng(nodeId: string, scale: number, data: Buffer): Promise<void> {
    const dir = this.cacheDir();
    if (!dir) return;
    await this.cached(join("png", `${nodeId.replace(":", "-")}@${scale}x.png`), async () => data, true);
  }
}

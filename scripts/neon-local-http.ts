/**
 * Dev/test only: a tiny server that speaks Neon's HTTP SQL protocol (what `@neondatabase/serverless`'s `neon()`
 * sends) and runs the queries on a plain local Postgres. Lets e2e and DB unit tests run without Neon.
 *
 *   NEON_LOCAL_HTTP_PORT=4444 tsx scripts/neon-local-http.ts
 *
 * The app uses it when `NEON_LOCAL_HTTP_URL` is set (see `src/server/db/neon-local.ts`). Never used on Vercel.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import pg from "pg";

type Query = { query: string; params?: unknown[] };

const PORT = Number(process.env.NEON_LOCAL_HTTP_PORT ?? 4444);
const pools = new Map<string, pg.Pool>();

// Values go back as text: the Neon driver parses them itself by type OID.
const rawTypes = { getTypeParser: () => (value: string) => value };

function pool(connectionString: string): pg.Pool {
  let p = pools.get(connectionString);
  if (!p) {
    const url = new URL(connectionString);
    url.searchParams.delete("sslmode");
    url.searchParams.delete("channel_binding");
    p = new pg.Pool({ connectionString: url.toString(), max: 10, types: rawTypes });
    pools.set(connectionString, p);
  }
  return p;
}

async function run(client: pg.PoolClient, q: Query) {
  const res = await client.query({ text: q.query, values: q.params ?? [], rowMode: "array" });
  return {
    command: res.command,
    rowCount: res.rowCount ?? 0,
    fields: res.fields.map((f) => ({ name: f.name, dataTypeID: f.dataTypeID })),
    rows: res.rows as unknown[][],
    rowAsArray: true,
  };
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

const ERROR_FIELDS = ["code", "detail", "hint", "position", "schema", "table", "column", "dataType", "constraint", "where", "severity"] as const;

async function handle(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "POST") return send(res, 405, { message: "POST only" });
  const conn = req.headers["neon-connection-string"];
  if (typeof conn !== "string") return send(res, 400, { message: "Neon-Connection-String header missing" });
  // Dev/test shim: only ever talks to a Postgres on this machine, whatever connection string a client sends.
  if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(new URL(conn).hostname)) return send(res, 403, { message: "Local databases only" });
  const body = JSON.parse(await readBody(req)) as Query | { queries: Query[] };
  const client = await pool(conn).connect();
  try {
    if ("queries" in body) {
      const iso = req.headers["neon-batch-isolation-level"];
      await client.query(typeof iso === "string" ? `BEGIN ISOLATION LEVEL ${iso.replace(/[^A-Za-z ]/g, "")}` : "BEGIN");
      try {
        const results = [];
        for (const q of body.queries) results.push(await run(client, q));
        await client.query("COMMIT");
        return send(res, 200, { results });
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }
    return send(res, 200, await run(client, body));
  } catch (err) {
    const e = err as Record<string, unknown> & { message?: string };
    const out: Record<string, unknown> = { message: e.message ?? String(err) };
    for (const k of ERROR_FIELDS) if (e[k] !== undefined) out[k] = e[k];
    return send(res, 400, out);
  } finally {
    client.release();
  }
}

createServer((req, res) => {
  handle(req, res).catch((err: unknown) => send(res, 500, { message: err instanceof Error ? err.message : String(err) }));
}).listen(PORT, "127.0.0.1", () => {
  console.log(`neon-local-http on http://127.0.0.1:${PORT}/sql`);
});

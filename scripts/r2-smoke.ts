/**
 * Live R2 check (`npm run storage:smoke`): check → presigned PUT → head → public GET → delete, on a
 * throwaway key under `smoke/`. Uses the same env and adapter as the app and packager. Prints no secrets.
 */
import { config as loadEnv } from "dotenv";
import { formatEnvProblems, parseStorageEnv } from "../src/server/env-schema";
import { createStorage, storageConfigFromEnv } from "../src/server/storage/create";
import { r2Endpoint } from "../src/server/storage/r2";

async function main() {
  loadEnv({ path: [".env.local", ".env"], quiet: true });
  const env = parseStorageEnv({ ...process.env, STORAGE_DRIVER: "r2" }, "r2");
  if (!env.ok) throw new Error(`R2 is not configured:\n${formatEnvProblems(env.problems)}`);
  const config = storageConfigFromEnv(env.env);
  if (config.driver !== "r2") throw new Error("Expected the R2 driver.");
  const storage = createStorage(config);
  console.log(`endpoint: ${r2Endpoint("ACCOUNT", config.jurisdiction).replace("ACCOUNT", "<R2_ACCOUNT_ID>")}`);

  const prefix = `smoke/${Date.now()}-${Math.random().toString(36).slice(2, 8)}/`;
  const key = `${prefix}test.txt`;
  const body = Buffer.from(`snagboard smoke ${new Date().toISOString()}\n`);
  try {
    await storage.check();
    console.log("check (list): ok");
    const signed = await storage.presignPut({ key, contentType: "text/plain", size: body.length, overwrite: false });
    const put = await fetch(signed.url, { method: "PUT", headers: signed.headers, body });
    if (!put.ok) throw new Error(`presigned PUT → ${put.status} ${await put.text()}`);
    console.log("presigned PUT: ok");
    const again = await fetch(signed.url, { method: "PUT", headers: signed.headers, body });
    console.log(`presigned PUT again (If-None-Match) → ${again.status} (expect 412)`);
    const head = await storage.head(key);
    if (head?.size !== body.length) throw new Error(`head → ${JSON.stringify(head)}`);
    console.log("head: ok");
    const get = await fetch(storage.publicUrl(key));
    const text = await get.text();
    if (!get.ok || text !== body.toString()) throw new Error(`public GET → ${get.status}`);
    console.log("public GET: ok");
    // A browser reads stored screenshots onto a canvas (re-stitch, colour picker) in CORS mode: the bucket must answer a
    // cross-origin GET with Access-Control-Allow-Origin (docs/r2-cors.json). Without it a re-stitch can't load its parts.
    const cors = await fetch(storage.publicUrl(key), { headers: { origin: "https://snagboard.example" } });
    const allow = cors.headers.get("access-control-allow-origin");
    console.log(allow ? `CORS GET: ok (access-control-allow-origin: ${allow})` : "CORS GET: MISSING access-control-allow-origin — apply docs/r2-cors.json (npm run storage:cors)");
    await cors.arrayBuffer();
  } finally {
    const n = await storage.deletePrefix(prefix).catch((e: unknown) => {
      console.error("delete failed:", e instanceof Error ? `${e.name}: ${e.message} ${JSON.stringify((e as { $metadata?: unknown }).$metadata ?? {})}` : e);
      return -1;
    });
    console.log(`delete: ${n} object(s)`);
    if (n >= 0) console.log(`head after delete: ${JSON.stringify(await storage.head(key))}`);
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? `${err.name}: ${err.message}` : err);
  process.exit(1);
});

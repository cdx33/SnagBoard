/**
 * Applies docs/r2-cors.json to the R2 bucket and reads it back (`npm run storage:cors`).
 * Browsers upload straight to R2 with presigned PUT URLs and download inbox zips / annotation JSON
 * from the public URL, so the bucket needs this CORS rule. If the R2 token may not change bucket
 * settings, paste docs/r2-cors.json in Cloudflare → R2 → <bucket> → Settings → CORS policy instead.
 */
import { readFileSync } from "node:fs";
import { GetBucketCorsCommand, PutBucketCorsCommand, type CORSRule } from "@aws-sdk/client-s3";
import { config as loadEnv } from "dotenv";
import { formatEnvProblems, parseStorageEnv } from "../src/server/env-schema";
import { storageConfigFromEnv } from "../src/server/storage/create";
import { createR2Client } from "../src/server/storage/r2";

interface CorsJson {
  AllowedOrigins: string[];
  AllowedMethods: string[];
  AllowedHeaders: string[];
  ExposeHeaders: string[];
  MaxAgeSeconds: number;
}

async function main() {
  loadEnv({ path: [".env.local", ".env"], quiet: true });
  const env = parseStorageEnv({ ...process.env, STORAGE_DRIVER: "r2" }, "r2");
  if (!env.ok) throw new Error(`R2 is not configured:\n${formatEnvProblems(env.problems)}`);
  const config = storageConfigFromEnv(env.env);
  if (config.driver !== "r2") throw new Error("Expected the R2 driver.");
  const rules = JSON.parse(readFileSync("docs/r2-cors.json", "utf8")) as CorsJson[];
  const CORSRules: CORSRule[] = rules.map((r) => ({ ...r }));
  const client = createR2Client(config);
  try {
    await client.send(new PutBucketCorsCommand({ Bucket: config.bucket, CORSConfiguration: { CORSRules } }));
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (name === "AccessDenied" || name === "Unauthorized") {
      console.error(`This R2 token may not change bucket settings. Paste docs/r2-cors.json in Cloudflare → R2 → ${config.bucket} → Settings → CORS policy.`);
      process.exit(1);
    }
    throw err;
  }
  const current = await client.send(new GetBucketCorsCommand({ Bucket: config.bucket }));
  console.log(`CORS on ${config.bucket}:\n${JSON.stringify(current.CORSRules, null, 2)}`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

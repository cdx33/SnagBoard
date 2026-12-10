/**
 * Snagboard packager CLI (docs/PACKAGER.md).
 *   npm run package:scan   -- --url "<figma url>"
 *   npm run package:build  -- --scan packages/<name>.scan.json
 *   npm run package:sample
 */
import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { parseArgs } from "node:util";
import { config as loadEnv } from "dotenv";
import { runBuild, StaleScanError } from "./build";
import { DEFAULT_LABEL_FRAME, DetectError } from "./detect";
import { FigmaError } from "./figma-client";
import { FigmaUrlError } from "./figma-url";
import { packageFileName, scanFileName } from "./naming";
import { publishToInbox, PublishError } from "./publish";
import { buildSample } from "./sample";
import { runScan, UsageError } from "./scan";
import { parseScanFile, ScanFileError } from "./scan-file";
import { buildSummary, scanSummary } from "./summary";
import { parseTokenNames } from "./tokens";
import { PackageInvalidError } from "./zip";
import { formatEnvProblems, parseStorageEnv } from "../src/server/env-schema";
import { createStorage, storageConfigFromEnv } from "../src/server/storage/create";

const PACKAGES_DIR = "packages";
const CACHE_DIR = ".packager-cache";
const log = (message: string) => console.log(message);

/**
 * Cloud sessions route HTTPS through a proxy that Node's fetch ignores unless NODE_USE_ENV_PROXY=1
 * (README §5). Re-run ourselves with it set, so `npm run package:*` just works everywhere.
 */
function ensureProxyEnv(): void {
  const proxied = process.env.HTTPS_PROXY || process.env.https_proxy;
  if (!proxied || process.env.NODE_USE_ENV_PROXY) return;
  const child = spawnSync(process.execPath, ["--disable-warning=UNDICI-EHPA", ...process.execArgv, ...process.argv.slice(1)], {
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_USE_ENV_PROXY: "1",
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --disable-warning=UNDICI-EHPA`.trim(),
    },
  });
  process.exit(child.status ?? 1);
}

const USAGE = `Usage:
  npm run package:scan   -- --url "<figma url>" [--include-archive] [--exclude "<regex>"]… [--label-frame TYPE] [--device-width 430]
  npm run package:build  -- --scan packages/<name>.scan.json [--scale 2] [--token-names tokens.json] [--concurrency 3] [--comments] [--no-publish] [--force]
  npm run package:sample [-- --out packages/sample.snagpkg.zip]`;

function args() {
  return parseArgs({
    allowPositionals: true,
    options: {
      url: { type: "string" },
      "include-archive": { type: "boolean", default: false },
      exclude: { type: "string", multiple: true, default: [] },
      "label-frame": { type: "string", default: DEFAULT_LABEL_FRAME },
      "device-width": { type: "string" },
      "save-fixture": { type: "string" },
      scan: { type: "string" },
      scale: { type: "string", default: "2" },
      "token-names": { type: "string" },
      concurrency: { type: "string", default: "3" },
      "no-publish": { type: "boolean", default: false },
      force: { type: "boolean", default: false },
      comments: { type: "boolean", default: false },
      out: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
}

function positiveInt(value: string | undefined, flag: string): number | null {
  if (value === undefined) return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new UsageError(`${flag} must be a positive whole number`);
  return n;
}

function figmaToken(): string {
  const token = process.env.FIGMA_TOKEN?.trim();
  if (!token) {
    throw new UsageError(
      "FIGMA_TOKEN is not set. Add it to .env.local (local) or to the session's environment variables (cloud). See docs/PACKAGER.md → Token.",
    );
  }
  return token;
}

async function scan(values: ReturnType<typeof args>["values"]) {
  if (!values.url) throw new UsageError(`--url is required.\n\n${USAGE}`);
  const result = await runScan({
    url: values.url,
    token: figmaToken(),
    includeArchive: values["include-archive"],
    exclude: values.exclude,
    labelFrame: values["label-frame"],
    deviceWidth: positiveInt(values["device-width"], "--device-width"),
    saveFixture: values["save-fixture"],
    log,
  });
  const path = join(PACKAGES_DIR, scanFileName(result.source.figmaFileName, result.source.rootNodeName));
  await mkdir(PACKAGES_DIR, { recursive: true });
  await writeFile(path, `${JSON.stringify(result, null, 2)}\n`);
  log(scanSummary(result, path));
}

async function build(values: ReturnType<typeof args>["values"]) {
  if (!values.scan) throw new UsageError(`--scan is required.\n\n${USAGE}`);
  const scale = Number(values.scale);
  if (scale !== 1 && scale !== 2) throw new UsageError("--scale must be 1 or 2");
  const concurrency = positiveInt(values.concurrency, "--concurrency") ?? 3;

  let raw: string;
  try {
    raw = await readFile(values.scan, "utf8");
  } catch {
    throw new UsageError(`Cannot read ${values.scan}. Run package:scan first.`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new UsageError(`${values.scan} is not valid JSON (check your edits).`);
  }
  const scanFile = parseScanFile(json, values.scan);

  let tokens;
  if (values["token-names"]) {
    tokens = parseTokenNames(JSON.parse(await readFile(values["token-names"], "utf8")));
    log(`Token names: ${Object.keys(tokens.colors).length} colours, ${tokens.fonts.length} fonts`);
  }

  const started = Date.now();
  const result = await runBuild({
    scan: scanFile,
    token: figmaToken(),
    scale,
    concurrency,
    force: values.force,
    comments: values.comments,
    tokens,
    cacheRoot: CACHE_DIR,
    log,
  });
  const fileName = packageFileName(scanFile.source.figmaFileName, scanFile.source.rootNodeName, new Date());
  const outPath = join(PACKAGES_DIR, fileName);
  await mkdir(PACKAGES_DIR, { recursive: true });
  await writeFile(outPath, result.zip);

  const names = new Map(result.manifest.screens.map((s) => [s.key, s.displayName]));
  log(buildSummary({ manifest: result.manifest, pairs: result.pairs, outPath, sizeBytes: result.zip.byteLength, seconds: (Date.now() - started) / 1000, names }));

  if (values["no-publish"]) {
    log("Not published (--no-publish). Import it by choosing the file in the import wizard.");
    return;
  }
  const appUrl = process.env.SNAGBOARD_URL?.trim();
  const passcode = process.env.TEAM_PASSCODE?.trim();
  // Default driver r2: packages go to the production app. STORAGE_DRIVER=local publishes to a local dev app.
  const storageEnv = parseStorageEnv(process.env, "r2");
  const missing = [...(appUrl ? [] : ["SNAGBOARD_URL"]), ...(passcode ? [] : ["TEAM_PASSCODE"])];
  if (!appUrl || !passcode || !storageEnv.ok) {
    const problems = [...missing.map((name) => ({ name, message: "is missing" })), ...(storageEnv.ok ? [] : storageEnv.problems)];
    log(`Not published to the inbox:\n${formatEnvProblems(problems)}\nImport it by choosing the file in the import wizard.`);
    return;
  }
  log(`Publishing to the Snagboard inbox at ${appUrl}…`);
  try {
    const published = await publishToInbox({
      zip: result.zip,
      fileName,
      manifest: result.manifest,
      storage: createStorage(storageConfigFromEnv(storageEnv.env)),
      appUrl,
      passcode,
    });
    log(`Import it: ${published.importUrl}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new PublishError(`Not published: ${message}\nThe package is saved at ${outPath} — you can also choose that file in the import wizard.`);
  }
}

async function sample(values: ReturnType<typeof args>["values"]) {
  const out = values.out ?? join(PACKAGES_DIR, "sample.snagpkg.zip");
  const result = await buildSample();
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, result.zip);
  log(`Sample package: ${relative(process.cwd(), out) || out} (${(result.zip.byteLength / 1024).toFixed(0)} KB, ${result.manifest.screens.length} screens, ${result.manifest.variantGroups.length} pair, ${result.manifest.duplicateGroups.length} duplicate group)`);
}

async function main() {
  ensureProxyEnv();
  loadEnv({ path: [".env.local", ".env"], quiet: true });
  const { values, positionals } = args();
  const command = positionals[0];
  if (values.help || !command) {
    log(USAGE);
    return;
  }
  if (command === "scan") return scan(values);
  if (command === "build") return build(values);
  if (command === "sample") return sample(values);
  throw new UsageError(`Unknown command "${command}".\n\n${USAGE}`);
}

main().catch((err: unknown) => {
  const known = [UsageError, PublishError, FigmaError, FigmaUrlError, StaleScanError, PackageInvalidError, DetectError, ScanFileError].some((E) => err instanceof E);
  console.error(`\n✖ ${err instanceof Error ? (known ? err.message : (err.stack ?? err.message)) : String(err)}`);
  process.exit(1);
});

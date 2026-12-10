import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";

/** The Cursor rules file (SPEC §9.5): `prompts/cursor/snagboard.mdc`, read at runtime (traced in next.config.ts). */

export const CURSOR_RULES_FILE = "snagboard.mdc";
let cache: Promise<string> | null = null;

export function cursorRules(): Promise<string> {
  cache ??= readFile(path.join(process.cwd(), "prompts", "cursor", CURSOR_RULES_FILE), "utf8").catch((err: unknown) => {
    cache = null;
    throw err;
  });
  return cache;
}

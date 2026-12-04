import { resolve } from "node:path";
import type { ResolvedStorageEnv } from "../env-schema";
import { createLocalStorage, type LocalStorageConfig } from "./local";
import { createR2Storage, type R2StorageConfig } from "./r2";
import type { Storage } from "./types";

/**
 * Pure storage factory (no `server-only`): the app (`./index.ts`) and the packager both build their
 * store from env through here, so they read and write the same keys and URLs.
 */

export type StorageConfig = R2StorageConfig | LocalStorageConfig;

export const DEFAULT_LOCAL_DIR = ".storage";
export const DEFAULT_LOCAL_URL = "http://localhost:3000/api/storage";

/** `env` must come from `parseStorageEnv` (which already checked the R2 vars are set). */
export function storageConfigFromEnv(env: ResolvedStorageEnv, signingSecret?: string): StorageConfig {
  if (env.STORAGE_DRIVER === "r2") {
    const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL, R2_JURISDICTION } = env;
    if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET || !R2_PUBLIC_URL) {
      throw new Error("R2 storage is not configured (R2_* variables).");
    }
    return {
      driver: "r2",
      accountId: R2_ACCOUNT_ID,
      accessKeyId: R2_ACCESS_KEY_ID,
      secretAccessKey: R2_SECRET_ACCESS_KEY,
      bucket: R2_BUCKET,
      ...(R2_JURISDICTION ? { jurisdiction: R2_JURISDICTION } : {}),
      publicUrl: R2_PUBLIC_URL,
    };
  }
  return {
    driver: "local",
    dir: resolve(env.STORAGE_LOCAL_DIR ?? DEFAULT_LOCAL_DIR),
    publicUrl: env.STORAGE_LOCAL_URL ?? DEFAULT_LOCAL_URL,
    signingSecret,
  };
}

export function createStorage(config: StorageConfig): Storage {
  return config.driver === "r2" ? createR2Storage(config) : createLocalStorage(config);
}

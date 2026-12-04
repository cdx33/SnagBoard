import "server-only";
import { getEnv } from "../env";
import { createStorage, storageConfigFromEnv } from "./create";
import type { LocalStorageConfig } from "./local";
import type { Storage } from "./types";

export type { Storage } from "./types";

let cached: Storage | undefined;

/** The app's file store (driver from `STORAGE_DRIVER`, SPEC §3). */
export function getStorage(): Storage {
  if (cached) return cached;
  const env = getEnv();
  cached = createStorage(storageConfigFromEnv(env, env.SESSION_SECRET));
  return cached;
}

/** Local driver settings when the app uses it (the `/api/storage` dev route); null with R2. */
export function getLocalStorageConfig(): LocalStorageConfig | null {
  const env = getEnv();
  const config = storageConfigFromEnv(env, env.SESSION_SECRET);
  return config.driver === "local" ? config : null;
}

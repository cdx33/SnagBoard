import { projectFilePrefix } from "@/lib/import/schemas";
import type { Storage } from "./types";

/** True when `url` is a public URL of a file stored under this project's `projects/<id>/` folder. Never throws. */
export function isProjectFileUrl(storage: Storage, projectId: string, url: string): boolean {
  return storage.keyFromUrl(url)?.startsWith(projectFilePrefix(projectId)) ?? false;
}

import type { Manifest } from "@shared/package-schema";
import type { PackageReader } from "./package-reader";

export interface LoadedPackage {
  reader: PackageReader;
  manifest: Manifest;
  fileName: string;
  /** Screen key → object URL of its thumbnail. */
  thumbs: Record<string, string>;
}

/** `/import?resume=<projectId>`: an unfinished import to continue with the same package. */
export interface ResumeTarget {
  projectId: string;
  name: string;
  packageId: string;
}

export function disposePackage(pkg: LoadedPackage): void {
  pkg.reader.dispose();
  Object.values(pkg.thumbs).forEach((url) => URL.revokeObjectURL(url));
}

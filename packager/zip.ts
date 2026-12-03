/** Write a package zip, then re-open it and validate it with the shared rules. */
import JSZip from "jszip";
import { validatePackageFiles, type PackageCheck } from "@shared/package-validate";
import type { Manifest } from "@shared/package-schema";

export class PackageInvalidError extends Error {
  constructor(public readonly errors: string[]) {
    super(`The package is not valid:\n${errors.slice(0, 30).map((e) => `  - ${e}`).join("\n")}`);
  }
}

export async function writePackageZip(manifest: Manifest, files: ReadonlyMap<string, Uint8Array | string>): Promise<Buffer> {
  const zip = new JSZip();
  // Fixed dates → the same input gives the same bytes.
  const date = new Date(manifest.createdAt);
  zip.file("manifest.json", JSON.stringify(manifest, null, 2), { date, compression: "DEFLATE", createFolders: false });
  for (const path of [...files.keys()].sort()) {
    const data = files.get(path) as Uint8Array | string;
    const compressed = path.endsWith(".json");
    zip.file(path, data, { date, compression: compressed ? "DEFLATE" : "STORE", createFolders: false });
  }
  return zip.generateAsync({ type: "nodebuffer", platform: "UNIX", compressionOptions: { level: 9 } });
}

export async function checkPackageZip(data: Uint8Array): Promise<PackageCheck> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    return { manifest: null, errors: ["The file is not a zip"] };
  }
  return validatePackageFiles(async (path) => {
    const entry = zip.file(path);
    return entry ? entry.async("uint8array") : null;
  });
}

/** Throws `PackageInvalidError` listing every problem. */
export async function assertValidPackageZip(data: Uint8Array): Promise<Manifest> {
  const check = await checkPackageZip(data);
  if (!check.manifest || check.errors.length > 0) throw new PackageInvalidError(check.errors);
  return check.manifest;
}

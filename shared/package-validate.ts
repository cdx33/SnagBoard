/**
 * Full package check (PACKAGE-FORMAT §1 "Validation rules the app enforces"): manifest schema + every file
 * exists + annotations parse + real image sizes match. Environment-neutral: the caller supplies `read`
 * (JSZip in the browser or Node). Used by the packager after writing a zip, and by the import wizard.
 */
import { readImageSize } from "./image-size";
import { annotationsSchema, manifestSchema, type Manifest } from "./package-schema";

export type ReadFile = (path: string) => Promise<Uint8Array | null>;

export interface PackageCheck {
  manifest: Manifest | null;
  errors: string[];
}

function formatPath(path: PropertyKey[]): string {
  return path.map((p) => (typeof p === "number" ? `[${p}]` : `.${String(p)}`)).join("").replace(/^\./, "");
}

export async function validatePackageFiles(read: ReadFile): Promise<PackageCheck> {
  const raw = await read("manifest.json");
  if (!raw) return { manifest: null, errors: ["manifest.json is missing — this is not a Snagboard package"] };

  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return { manifest: null, errors: ["manifest.json is not valid JSON"] };
  }
  const parsed = manifestSchema.safeParse(json);
  if (!parsed.success) {
    return { manifest: null, errors: parsed.error.issues.map((i) => `manifest ${formatPath(i.path)}: ${i.message}`) };
  }
  const manifest = parsed.data as Manifest;
  const errors: string[] = [];

  for (const s of manifest.screens) {
    const image = await read(s.image.path);
    if (!image) errors.push(`${s.displayName}: ${s.image.path} is missing`);
    else {
      const size = readImageSize(image);
      if (!size) errors.push(`${s.displayName}: ${s.image.path} is not a PNG or WebP image`);
      else if (size.width !== s.image.width || size.height !== s.image.height)
        errors.push(`${s.displayName}: ${s.image.path} is ${size.width}×${size.height}, manifest says ${s.image.width}×${s.image.height}`);
    }

    const thumb = await read(s.thumb.path);
    if (!thumb) errors.push(`${s.displayName}: ${s.thumb.path} is missing`);
    else {
      const size = readImageSize(thumb);
      if (!size || size.width !== s.thumb.width || size.height !== s.thumb.height)
        errors.push(`${s.displayName}: ${s.thumb.path} size does not match the manifest`);
    }

    const ann = await read(s.annotationsPath);
    if (!ann) errors.push(`${s.displayName}: ${s.annotationsPath} is missing`);
    else {
      try {
        const result = annotationsSchema.safeParse(JSON.parse(new TextDecoder().decode(ann)));
        if (!result.success) {
          const first = result.error.issues[0];
          errors.push(`${s.displayName}: ${s.annotationsPath} ${formatPath(first.path)}: ${first.message}`);
        } else if (result.data.screenKey !== s.key) {
          errors.push(`${s.displayName}: ${s.annotationsPath} is for screen ${result.data.screenKey}`);
        }
      } catch {
        errors.push(`${s.displayName}: ${s.annotationsPath} is not valid JSON`);
      }
    }
  }
  return { manifest, errors };
}

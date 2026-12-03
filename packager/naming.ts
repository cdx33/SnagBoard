/** File names for scan files and packages. Pure. */

export function slugify(value: string, max = 40): string {
  const slug = value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
  return slug || "figma";
}

export function baseName(fileName: string, rootName: string): string {
  return `${slugify(fileName)}-${slugify(rootName)}`;
}

/** `yyyymmdd-hhmm` in UTC. */
export function stamp(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}-${p(date.getUTCHours())}${p(date.getUTCMinutes())}`;
}

export function scanFileName(fileName: string, rootName: string): string {
  return `${baseName(fileName, rootName)}.scan.json`;
}

export function packageFileName(fileName: string, rootName: string, date: Date): string {
  return `${baseName(fileName, rootName)}-${stamp(date)}.snagpkg.zip`;
}

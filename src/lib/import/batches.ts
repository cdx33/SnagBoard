/** Split items into request batches that stay under a JSON byte budget (SPEC §10: ≤ 2.5 MB per request). */
export function splitIntoBatches<T>(items: readonly T[], maxBytes: number, maxCount = 200): T[][] {
  const encoder = new TextEncoder();
  const batches: T[][] = [];
  let current: T[] = [];
  let bytes = 2; // `[]`
  for (const item of items) {
    const size = encoder.encode(JSON.stringify(item)).length + 1;
    if (size + 64 > maxBytes) throw new Error("One screen's data is larger than a request allows.");
    if (current.length > 0 && (bytes + size + 64 > maxBytes || current.length >= maxCount)) {
      batches.push(current);
      current = [];
      bytes = 2;
    }
    current.push(item);
    bytes += size;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

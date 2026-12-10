import { describe, expect, it } from "vitest";
import { PROJECT_NAME_MAX } from "@/lib/import/schemas";
import { defaultCopyName, duplicateBodySchema } from "./schemas";

describe("duplicate project body (SPEC §10.1)", () => {
  const ok = { name: "My app (copy)", options: { issues: true, buildShots: true, progress: true } };

  it("accepts every combination that keeps build shots for issues", () => {
    expect(duplicateBodySchema.safeParse(ok).success).toBe(true);
    expect(duplicateBodySchema.safeParse({ ...ok, options: { issues: false, buildShots: false, progress: false } }).success).toBe(true);
    expect(duplicateBodySchema.safeParse({ ...ok, options: { issues: false, buildShots: true, progress: false } }).success).toBe(true);
  });

  it("rejects issues without build shots, an empty name and missing options", () => {
    expect(duplicateBodySchema.safeParse({ ...ok, options: { issues: true, buildShots: false, progress: true } }).success).toBe(false);
    expect(duplicateBodySchema.safeParse({ ...ok, name: "   " }).success).toBe(false);
    expect(duplicateBodySchema.safeParse({ name: "x" }).success).toBe(false);
  });

  it("names the copy '<name> (copy)' within the name limit", () => {
    expect(defaultCopyName("Acme app")).toBe("Acme app (copy)");
    const long = defaultCopyName("x".repeat(PROJECT_NAME_MAX));
    expect(long).toHaveLength(PROJECT_NAME_MAX);
    expect(long.endsWith(" (copy)")).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { canTransition, ISSUE_STATUSES, SLUG_LENGTH } from "@shared/constants";
import { displayNameSchema } from "@shared/display-name";
import { isProjectSlug, newProjectSlug } from "@shared/slug";

describe("status transitions (SPEC §5)", () => {
  const allowed = new Set(["suggested→open", "open→resolved", "open→wont_fix", "resolved→open", "wont_fix→open"]);

  it("allows exactly the listed transitions", () => {
    for (const from of ISSUE_STATUSES) {
      for (const to of ISSUE_STATUSES) {
        expect(canTransition(from, to), `${from}→${to}`).toBe(allowed.has(`${from}→${to}`));
      }
    }
  });
});

describe("project slug", () => {
  it("is 12 url-safe chars without look-alikes", () => {
    for (let i = 0; i < 200; i++) {
      const slug = newProjectSlug();
      expect(slug).toHaveLength(SLUG_LENGTH);
      expect(slug).not.toMatch(/[01lIoO_-]/);
      expect(isProjectSlug(slug)).toBe(true);
    }
    expect(isProjectSlug("not-a-slug")).toBe(false);
    expect(isProjectSlug("abcdefghijk0")).toBe(false);
  });
});

describe("display name", () => {
  it("is trimmed and 2–40 chars", () => {
    expect(displayNameSchema.parse("  Anna ")).toBe("Anna");
    expect(displayNameSchema.safeParse("A").success).toBe(false);
    expect(displayNameSchema.safeParse("x".repeat(41)).success).toBe(false);
  });
});

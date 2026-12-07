import { describe, expect, it } from "vitest";
import { parseSuggestions, parseSuggestionsText, suggestionsSchema } from "@shared/suggestions-schema";

const base = {
  format: "snag-suggestions@1",
  project: "abc123def456",
  suggestions: [
    {
      screenKey: "101-530",
      target: "build",
      shape: "box",
      x: 0.05,
      y: 0.14,
      w: 0.4,
      h: 0.03,
      elementName: "Price",
      body: "Price is #000000 in the build; design uses #542338 (Cherry Cocoa).",
      severity: "P2",
    },
  ],
};

describe("suggestions schema", () => {
  it("accepts the documented example", () => {
    expect(suggestionsSchema.safeParse(base).success).toBe(true);
  });

  it("defaults severity to P2 and accepts pins without w/h", () => {
    const r = suggestionsSchema.safeParse({
      ...base,
      suggestions: [{ screenKey: "1-2", target: "design", shape: "pin", x: 0.5, y: 0.5, elementName: "Title", body: "Wrong font" }],
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.suggestions[0]!.severity).toBe("P2");
  });

  it("takes an optional issue type (B10)", () => {
    const withType = (type: string) => ({ ...base, suggestions: [{ ...base.suggestions[0], type }] });
    const r = suggestionsSchema.safeParse(withType("colour"));
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.suggestions[0]!.type).toBe("colour");
    expect(suggestionsSchema.safeParse(withType("color")).success).toBe(false);
  });

  it("rejects w/h on a pin, coordinates outside 0..1 and boxes without size", () => {
    const pinWithSize = { ...base.suggestions[0], shape: "pin" };
    expect(suggestionsSchema.safeParse({ ...base, suggestions: [pinWithSize] }).success).toBe(false);
    expect(suggestionsSchema.safeParse({ ...base, suggestions: [{ ...base.suggestions[0], x: 1.2 }] }).success).toBe(false);
    const noW: Record<string, unknown> = { ...base.suggestions[0] };
    delete noW.w;
    expect(suggestionsSchema.safeParse({ ...base, suggestions: [noW] }).success).toBe(false);
  });

  it("rejects more than 200 suggestions and a wrong format", () => {
    const many = Array.from({ length: 201 }, () => base.suggestions[0]);
    expect(suggestionsSchema.safeParse({ ...base, suggestions: many }).success).toBe(false);
    expect(suggestionsSchema.safeParse({ ...base, format: "snag-suggestions@2" }).success).toBe(false);
  });
});

describe("lenient parsing (paste dialog and API)", () => {
  const ok = base.suggestions[0]!;

  it("keeps the good suggestions and explains the bad ones", () => {
    const r = parseSuggestions({ ...base, suggestions: [ok, { ...ok, x: 2 }, { ...ok, severity: "P9" }, "nope"] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rows.map((x) => x.suggestion !== null)).toEqual([true, false, false, false]);
    expect(r.rows[1]!.error).toMatch(/^x:/);
    expect(r.rows[2]!.error).toMatch(/^severity:/);
  });

  it("fails the whole paste on a wrong envelope", () => {
    expect(parseSuggestions({ ...base, format: "x" })).toMatchObject({ ok: false });
    expect(parseSuggestions({ ...base, project: "" })).toMatchObject({ ok: false });
    expect(parseSuggestions({ ...base, suggestions: [] })).toMatchObject({ ok: false, error: "No suggestions in the list." });
    expect(parseSuggestions([])).toMatchObject({ ok: false });
    expect(parseSuggestions({ ...base, suggestions: Array.from({ length: 201 }, () => ok) })).toMatchObject({ ok: false });
  });

  it("reads text, with or without a ```json fence, and reports bad JSON", () => {
    const json = JSON.stringify(base);
    expect(parseSuggestionsText(json).ok).toBe(true);
    expect(parseSuggestionsText("```json\n" + json + "\n```").ok).toBe(true);
    expect(parseSuggestionsText("  ```\n" + json + "\n```  ").ok).toBe(true);
    expect(parseSuggestionsText("{ not json")).toMatchObject({ ok: false });
    expect(parseSuggestionsText("   ")).toMatchObject({ ok: false, error: "Paste the JSON first." });
  });
});

import { describe, expect, it } from "vitest";
import { patchIssueBodySchema } from "@/lib/issues/schemas";
import { jiraKeySchema, parseJiraKeys } from "@/lib/jira";

describe("parseJiraKeys", () => {
  it("reads '#12 ABC-123' lines (and the other shapes people paste)", () => {
    const r = parseJiraKeys("#12 ABC-123\n13: abc-124\nSNAG-14,ABC-125\n15 - ABC-126\n\n// comment\n  #16   ABC-127  ");
    expect(r.errors).toEqual([]);
    expect(r.entries).toEqual([
      { number: 12, key: "ABC-123" },
      { number: 13, key: "ABC-124" },
      { number: 14, key: "ABC-125" },
      { number: 15, key: "ABC-126" },
      { number: 16, key: "ABC-127" },
    ]);
  });

  it("reads JSON, with # or SNAG- in the keys and null to clear", () => {
    const r = parseJiraKeys('{"12":"ABC-123","#13":"abc-124","SNAG-14":null}');
    expect(r.errors).toEqual([]);
    expect(r.entries).toEqual([
      { number: 12, key: "ABC-123" },
      { number: 13, key: "ABC-124" },
      { number: 14, key: null },
    ]);
  });

  it("lists lines it can't read instead of guessing", () => {
    const r = parseJiraKeys("#12 ABC-123\nnonsense\n#13 123-ABC\n#14");
    expect(r.entries).toEqual([{ number: 12, key: "ABC-123" }]);
    expect(r.errors.map((e) => e.line)).toEqual(["nonsense", "#13 123-ABC", "#14"]);
  });

  it("the last line for a number wins", () => {
    expect(parseJiraKeys("#12 ABC-1\n#12 ABC-2").entries).toEqual([{ number: 12, key: "ABC-2" }]);
  });

  it("reports invalid JSON and wrong shapes", () => {
    expect(parseJiraKeys("{oops").errors).toHaveLength(1);
    expect(parseJiraKeys('{"x":"ABC-1"}').errors[0]?.message).toMatch(/issue number/);
    expect(parseJiraKeys('{"12":5}').errors[0]?.message).toMatch(/text/);
  });
});

describe("jiraKeySchema", () => {
  it("upper-cases and checks the shape", () => {
    expect(jiraKeySchema.parse(" abc-12 ")).toBe("ABC-12");
    expect(jiraKeySchema.parse("PROJ_X2-1")).toBe("PROJ_X2-1");
    for (const bad of ["ABC", "1ABC-1", "A-1", "ABC-", "ABC-1x", "ABC 1"]) expect(jiraKeySchema.safeParse(bad).success).toBe(false);
  });
});


describe("PATCH body (write API)", () => {
  it("lets a body that only sets jiraKey leave out version", () => {
    expect(patchIssueBodySchema.safeParse({ jiraKey: "abc-1" })).toMatchObject({ success: true, data: { jiraKey: "ABC-1" } });
    expect(patchIssueBodySchema.safeParse({ jiraKey: null }).success).toBe(true);
  });

  it("requires version for any other change, also next to jiraKey", () => {
    expect(patchIssueBodySchema.safeParse({ severity: "P1" }).success).toBe(false);
    expect(patchIssueBodySchema.safeParse({ jiraKey: "ABC-1", status: "resolved" }).success).toBe(false);
    expect(patchIssueBodySchema.safeParse({ version: 2, jiraKey: "ABC-1", status: "resolved" }).success).toBe(true);
  });

  it("rejects an empty body and a bad key", () => {
    expect(patchIssueBodySchema.safeParse({ version: 1 }).success).toBe(false);
    expect(patchIssueBodySchema.safeParse({ jiraKey: "nope" }).success).toBe(false);
  });
});

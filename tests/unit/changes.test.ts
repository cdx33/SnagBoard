import { describe, expect, it } from "vitest";
import { CHANGES_MAX, detectPasteFormat, parseChanges, parseChangesText, type ChangeRow } from "@shared/changes-schema";
import { stripCodeFence } from "@shared/suggestions-schema";
import { planChangeRows, type ChangeIssueFacts } from "@/lib/changes/plan";
import { rowCanApply } from "@/lib/changes/types";
import type { DuplicateTarget } from "@/lib/issues/duplicates";

/** Paste from Claude — `snag-changes@1` (SPEC §9, PACKAGE-FORMAT §6): parsing, format detection, preview plan. */

const payload = (changes: unknown[], extra: Record<string, unknown> = {}) => ({ format: "snag-changes@1", project: "abc", changes, ...extra });

describe("snag-changes@1 parsing", () => {
  it("reads set and new rows, and keeps bad rows as invalid with a reason", () => {
    const r = parseChanges(
      payload(
        [
          { issue: 12, set: { severity: "P1", jiraKey: "abc-101" } },
          { issue: 14, set: { duplicateOf: 12 } },
          { issue: 15, set: {} },
          { issue: 16, set: { colour: "red" } },
          { new: { screenKey: "101-2", target: "design", shape: "pin", x: 0.4, y: 0.2, elementName: "Price", body: "Price is bold.", severity: "P3" } },
          { new: { screenKey: "101-2" } },
        ],
        { note: "  Triage  " },
      ),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.note).toBe("Triage");
    expect(r.rows.map((x) => x.kind)).toEqual(["set", "set", "invalid", "invalid", "new", "invalid"]);
    expect(r.rows[0]).toMatchObject({ set: { severity: "P1", jiraKey: "ABC-101" } });
    expect((r.rows[2] as Extract<ChangeRow, { kind: "invalid" }>).error).toMatch(/say what to change/);
    expect((r.rows[3] as Extract<ChangeRow, { kind: "invalid" }>).issue).toBe(16);
    expect((r.rows[5] as Extract<ChangeRow, { kind: "invalid" }>).error).toMatch(/^new\./);
  });

  it("refuses the wrong format, an empty list or too many rows", () => {
    expect(parseChanges({ format: "snag-changes@2", project: "abc", changes: [] })).toMatchObject({ ok: false });
    expect(parseChanges(payload([]))).toMatchObject({ ok: false, error: "No changes in the list." });
    expect(parseChanges(payload(Array.from({ length: CHANGES_MAX + 1 }, () => ({ issue: 1, set: { severity: "P1" } }))))).toMatchObject({ ok: false });
    expect(parseChangesText("not json")).toMatchObject({ ok: false });
  });
});

describe("Paste from Claude: format detection and finding the block", () => {
  const changes = JSON.stringify(payload([{ issue: 14, set: { duplicateOf: 12 } }]), null, 2);

  it("detects changes, suggestions and Jira keys", () => {
    expect(detectPasteFormat(changes)).toBe("changes");
    expect(detectPasteFormat('{"format":"snag-suggestions@1","project":"abc","suggestions":[]}')).toBe("suggestions");
    expect(detectPasteFormat("#12 ABC-101\n#13 ABC-102")).toBe("jira");
    expect(detectPasteFormat('{"12": "ABC-101"}')).toBe("jira");
    expect(detectPasteFormat("hello")).toBe("unknown");
    expect(detectPasteFormat("")).toBe("unknown");
    // Opened as "Paste Jira keys": mixed lines still count, so the preview can list the unusable ones.
    expect(detectPasteFormat("#1 ABC-1\nnot a line")).toBe("unknown");
    expect(detectPasteFormat("#1 ABC-1\nnot a line", { jiraFirst: true })).toBe("jira");
    expect(detectPasteFormat("just words", { jiraFirst: true })).toBe("unknown");
  });

  it("takes the JSON block out of a whole Claude answer", () => {
    const answer = `# Triage report\n\n1. Duplicates: SNAG-14 = SNAG-12.\n\n\`\`\`json\n${changes}\n\`\`\`\n\nLet me know if you want more.`;
    expect(stripCodeFence(answer)).toBe(changes);
    expect(detectPasteFormat(answer)).toBe("changes");
    expect(parseChangesText(answer)).toMatchObject({ ok: true, project: "abc" });
    // Two blocks: the last one with a format wins; a plain example block before it is ignored.
    const two = `Example:\n\`\`\`\n{ "x": 1 }\n\`\`\`\nAnswer:\n\`\`\`json\n${changes}\n\`\`\``;
    expect(stripCodeFence(two)).toBe(changes);
  });

  it("takes Jira-key lines out of an answer, and leaves bare input alone", () => {
    const answer = "Created 2 tickets.\n\n```\n#12 ABC-101\n#13 ABC-102\n```\n";
    expect(stripCodeFence(answer)).toBe("#12 ABC-101\n#13 ABC-102");
    expect(detectPasteFormat(answer)).toBe("jira");
    expect(stripCodeFence("```json\n{}\n```")).toBe("{}");
    expect(stripCodeFence("  #1 A-1  ")).toBe("#1 A-1");
  });
});

describe("planChangeRows (preview)", () => {
  const facts = (number: number, over: Partial<ChangeIssueFacts> = {}): ChangeIssueFacts => ({
    number,
    version: 1,
    status: "open",
    platformState: { ios: { status: "open", resolvedAt: null, resolvedBy: null, lastConfirmedRound: null }, android: { status: "resolved", resolvedAt: null, resolvedBy: null, lastConfirmedRound: null } },
    severity: "P2",
    type: null,
    assignee: null,
    duplicateOf: null,
    jiraKey: null,
    deleted: false,
    hasDuplicates: false,
    ...over,
  });
  const issues = new Map([
    [12, facts(12, { hasDuplicates: true })],
    [14, facts(14)],
    [15, facts(15, { status: "suggested" })],
    [16, facts(16, { duplicateOf: 12 })],
    [17, facts(17, { platformState: { ios: { status: "open", resolvedAt: null, resolvedBy: null, lastConfirmedRound: null } } })],
    [18, facts(18)],
    [19, facts(19)],
  ]);
  const target = (f: ChangeIssueFacts): DuplicateTarget => ({ number: f.number, status: f.status, duplicateOf: f.duplicateOf, deleted: f.deleted });
  const targets = new Map([...issues.values()].map((f) => [f.number, target(f)]));
  const plan = (changes: unknown[]) => {
    const parsed = parseChanges(payload(changes));
    if (!parsed.ok) throw new Error(parsed.error);
    return planChangeRows({ rows: parsed.rows, issues, targets, newRows: new Map() });
  };

  it("one row per field, old → new, needs team", () => {
    const { rows, planned } = plan([{ issue: 14, set: { severity: "P1", assignee: "Anna" } }]);
    expect(rows.map((r) => [r.id, r.label, r.from, r.to, r.warning, r.needsTeam])).toEqual([
      ["0:severity", "Severity", "P2", "P1", null, true],
      ["0:assignee", "Assignee", "—", "Anna", null, true],
    ]);
    expect(planned).toEqual([
      { rowId: "0:severity", number: 14, field: "severity", platform: null, from: "P2", to: "P1" },
      { rowId: "0:assignee", number: 14, field: "assignee", platform: null, from: null, to: "Anna" },
    ]);
    expect(rowCanApply(rows[0]!, false)).toBe(false);
    expect(rowCanApply(rows[0]!, true)).toBe(true);
  });

  it("status for every platform skips the ones already there; a per-platform status checks the platform", () => {
    const all = plan([{ issue: 14, set: { status: "resolved" } }]);
    expect(all.rows.map((r) => [r.id, r.warning])).toEqual([["0:status:ios", null]]);
    const one = plan([{ issue: 17, set: { status: { android: "resolved" } } }]);
    expect(one.rows[0]!.warning).toMatch(/isn't on Android/);
    const same = plan([{ issue: 14, set: { status: { android: "resolved" } } }]);
    expect(same.rows[0]!.warning).toBe("Already resolved.");
    // Reopen: iOS is already open, so only Android changes.
    const reopen = plan([{ issue: 14, set: { status: "open" } }]);
    expect(reopen.rows.map((r) => [r.id, r.from, r.to, r.warning])).toEqual([["0:status:android", "resolved", "open", null]]);
  });

  it("warns for unknown, suggested and unchanged issues", () => {
    const { rows, planned } = plan([
      { issue: 99, set: { severity: "P1" } },
      { issue: 15, set: { severity: "P1" } },
      { issue: 14, set: { severity: "P2" } },
    ]);
    expect(rows.map((r) => r.warning)).toEqual(["SNAG-99 doesn't exist in this project.", "SNAG-15 is still suggested — accept it in the app first.", "Already P2."]);
    expect(planned).toEqual([]);
  });

  it("applies the duplicate rules, also across the batch", () => {
    const { rows, planned } = plan([
      { issue: 14, set: { duplicateOf: 14 } },
      { issue: 12, set: { duplicateOf: 99 } },
      { issue: 17, set: { duplicateOf: 16 } },
      { issue: 18, set: { duplicateOf: 12 } },
      { issue: 19, set: { duplicateOf: 18 } },
      { issue: 15, set: { duplicateOf: 12 } },
    ]);
    expect(rows[0]!.warning).toMatch(/itself/);
    expect(rows[1]!.warning).toMatch(/has duplicates of its own/);
    expect(rows[2]!.warning).toMatch(/itself a duplicate of #12/);
    // 18 → 12 alone would be fine, but 19 → 18 in the same paste makes 18 an original: refused both ways.
    expect(rows[3]!.warning).toMatch(/has duplicates of its own/);
    expect(rows[4]!.warning).toMatch(/marked as a duplicate in this paste too/);
    expect(rows[5]!.warning).toMatch(/still suggested/);
    expect(planned).toEqual([]);
    expect(plan([{ issue: 18, set: { duplicateOf: 12 } }]).planned).toEqual([{ rowId: "0:duplicateOf", number: 18, field: "duplicateOf", platform: null, from: null, to: 12 }]);
    expect(plan([{ issue: 16, set: { duplicateOf: null } }]).rows[0]).toMatchObject({ from: "SNAG-12", to: "—", warning: null });
  });

  it("the later row wins when the same field is changed twice", () => {
    const { rows, planned } = plan([
      { issue: 14, set: { severity: "P1" } },
      { issue: 14, set: { severity: "P3" } },
    ]);
    expect(rows[0]!.warning).toBe("A later row changes this too — that one is used.");
    expect(planned).toEqual([{ rowId: "1:severity", number: 14, field: "severity", platform: null, from: "P2", to: "P3" }]);
  });

  it("new rows don't need team; invalid rows are listed", () => {
    const parsed = parseChanges(payload([{ new: { screenKey: "101-2", target: "design", shape: "pin", x: 0.4, y: 0.2, elementName: "Price", body: "Price is bold.", severity: "P3" } }, { issue: 3 }]));
    if (!parsed.ok) throw new Error(parsed.error);
    const { rows } = planChangeRows({ rows: parsed.rows, issues, targets, newRows: new Map([[0, { index: 0, where: "PDP › Price", label: "New suggestion: Price", severity: "P3", error: null }]]) });
    expect(rows[0]).toMatchObject({ id: "0:new", needsTeam: false, warning: null, where: "PDP › Price" });
    expect(rowCanApply(rows[0]!, false)).toBe(true);
    expect(rows[1]).toMatchObject({ field: "invalid", needsTeam: false });
    expect(rows[1]!.warning).not.toBeNull();
  });
});

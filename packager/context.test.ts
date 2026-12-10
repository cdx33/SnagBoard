import { describe, expect, it } from "vitest";
import { annotationsSchema } from "@shared/package-schema";
import { designContextSchema, type DesignContextItem } from "@shared/design-context";
import { canvasContext, categoryColumns, edgeDistance, matchComments, mergeContext, nodeText, placeOf, screenContext, type ContextScreen } from "./context";
import type { DetectedCategory } from "./detect";
import { FigmaClient, FigmaError } from "./figma-client";
import type { FigmaComment, FigmaNode } from "./figma-types";
import { buildSample } from "./sample";

const text = (id: string, characters: string, x: number, y: number, w = 200, h = 20): FigmaNode => ({
  id,
  name: characters.slice(0, 20),
  type: "TEXT",
  characters,
  absoluteBoundingBox: { x, y, width: w, height: h },
});
const frame = (id: string, name: string, x: number, y: number, w: number, h: number, children: FigmaNode[] = [], type = "FRAME"): FigmaNode => ({
  id,
  name,
  type,
  absoluteBoundingBox: { x, y, width: w, height: h },
  children,
});

const categories: DetectedCategory[] = [
  { key: "c1", name: "pdp (product display page)", order: 1, source: "heading" },
  { key: "c2", name: "Cart", order: 2, source: "section" },
];

const screen = (key: string, x: number, y: number, extra: Partial<ContextScreen> = {}): ContextScreen => ({
  key: key.replace(":", "-"),
  figmaNodeId: key,
  stateLabel: null,
  categoryKey: "c1",
  include: true,
  frame: { x, y, width: 430, height: 932 },
  ...extra,
});

// Two screens 100 px apart in a row at y = 1000; a third one in a section.
const A = screen("101:1", 0, 1000, { stateLabel: "Default" });
const B = screen("101:2", 530, 1000);
const C = screen("101:3", 5000, 1000, { categoryKey: "c2" });
const root: FigmaNode = frame("100:1", "Page", 0, 0, 0, 0, [], "CANVAS");
root.children = [
  frame(A.figmaNodeId, "PDP", 0, 1000, 430, 932),
  frame(B.figmaNodeId, "PDP 2", 530, 1000, 430, 932),
  text("1:1", "pdp (product display page)", 0, 500), // the category heading: left out
  text("1:2", "GWP states: reached / not reached", 0, 900), // 80 px above A: a label
  text("1:3", "Too far up", 0, 500 - 100), // 580 px above: no
  text("1:4", "Off to the side", 2000, 950), // no x overlap: no
  frame("1:5", "TYPE", 0, 940, 200, 40, [text("1:6", "Default", 10, 950)]), // equals A's state label: left out
  frame("1:7", "Header group", 530, 700, 400, 60, [text("1:8", "Second line", 540, 730), text("1:9", "First line", 540, 710)]),
  frame("1:10", "Note", 0, 1940, 300, 80, [frame("1:11", "inner", 0, 1950, 300, 60, [text("1:12", "Shallow text", 10, 1960)])], "INSTANCE"),
  frame("1:13", "Notes - pricing", 470, 1200, 50, 50, [], "FRAME"), // between A and B: 40 / 10 px → B only
  { id: "1:14", name: "Sticky", type: "STICKY", characters: "Sticky on top of B", absoluteBoundingBox: { x: 600, y: 1100, width: 100, height: 100 } },
  frame("1:15", "Note", 3000, 3000, 100, 100, [text("1:16", "Far away", 3000, 3000)], "INSTANCE"), // > 300 px from all
  {
    id: "200:1",
    name: "Cart",
    type: "SECTION",
    absoluteBoundingBox: { x: 4900, y: 0, width: 800, height: 3000 },
    children: [frame(C.figmaNodeId, "CART", 5000, 1000, 430, 932), text("2:1", "Empty cart state", 5000, 950)],
  },
];
// Comments-only text for the notes-pricing frame is fetched deep by build:
const deepNotes = new Map<string, FigmaNode>([["1:13", frame("1:13", "Notes - pricing", 470, 1200, 50, 50, [text("1:17", "Price turns red on sale", 470, 1210)])]]);

describe("canvasContext (labels and notes)", () => {
  const out = canvasContext(root, [A, B, C], categories, deepNotes);
  const texts = (key: string, source: DesignContextItem["source"]) => (out.get(key) ?? []).filter((i) => i.source === source).map((i) => i.text);

  it("takes labels within 400 px above that overlap the screen's x-range, top to bottom, without the heading or state label", () => {
    expect(texts("101-1", "label")).toEqual(["GWP states: reached / not reached"]);
    expect(texts("101-2", "label")).toEqual(["First line · Second line"]);
    expect(texts("101-3", "label")).toEqual(["Empty cart state"]);
  });

  it("gives a note to the screens it overlaps, else to the nearest one within 300 px", () => {
    expect(texts("101-1", "note")).toEqual(["Shallow text"]); // 8 px under A (B is 100 px further)
    expect(texts("101-2", "note")).toEqual(["Price turns red on sale", "Sticky on top of B"]);
    expect([...out.values()].flat().some((i) => i.text === "Far away")).toBe(false);
    expect(out.get("101-2")!.find((i) => i.source === "note")).toMatchObject({ nodeId: "1:13", nodeName: "Notes - pricing" });
  });

  it("skips excluded screens", () => {
    const off = canvasContext(root, [A, { ...B, include: false }], categories);
    expect(off.has("101-2")).toBe(false);
  });

  it("measures edge distance", () => {
    expect(edgeDistance({ x: 0, y: 0, width: 10, height: 10 }, { x: 13, y: 14, width: 5, height: 5 })).toBe(5);
    expect(edgeDistance({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 5, height: 5 })).toBe(0);
  });

  it("reads note text from TEXT descendants top to bottom", () => {
    expect(nodeText(frame("x", "Note", 0, 0, 10, 10, [text("b", "two", 0, 20), text("a", "one", 0, 0)]), "\n")).toBe("one\ntwo");
  });
});

describe("screenContext (Dev Mode annotations, component descriptions)", () => {
  const tree: FigmaNode = {
    ...frame("101:1", "PDP", 0, 0, 430, 932),
    children: [
      { ...frame("1:1", "Size chip", 10, 10, 100, 40), annotations: [{ label: "Tap opens the size guide", properties: [{ type: "width" }] }] },
      { ...frame("1:2", "Hidden", 10, 60, 100, 40), visible: false, annotations: [{ label: "never" }] },
      { ...frame("I1:3;1", "GWP cell", 0, 100, 430, 96, [], "INSTANCE"), componentId: "c:1" },
      { ...frame("I1:4;1", "GWP cell 2", 0, 200, 430, 96, [], "INSTANCE"), componentId: "c:2" }, // same set: once
      { ...frame("I1:5;1", "Button", 0, 300, 430, 50, [], "INSTANCE"), componentId: "c:3" }, // empty description
      { ...frame("I1:6;1", "Badge", 0, 400, 50, 20, [], "INSTANCE"), componentId: "c:4" }, // own description
      { ...frame("1:7", "Markdown only", 0, 500, 50, 20), annotations: [{ labelMarkdown: "**Bold** note" }] },
    ],
  };
  const index = {
    components: {
      "c:1": { name: "Type=Reached", componentSetId: "s:1", description: "" },
      "c:2": { name: "Type=Not reached", componentSetId: "s:1" },
      "c:3": { name: "Button", description: "   " },
      "c:4": { name: "Badge", description: "New in or bestseller" },
    },
    componentSets: { "s:1": { name: "SuperListCell-GWP", description: "Shows the free gift progress" } },
  };
  const r = screenContext(tree, index);

  it("collects annotations with their layer and annotated properties, skipping hidden layers", () => {
    expect(r.items.filter((i) => i.source === "annotation")).toEqual([
      { source: "annotation", text: "Tap opens the size guide · shows: width", nodeId: "1:1", nodeName: "Size chip" },
      { source: "annotation", text: "**Bold** note", nodeId: "1:7", nodeName: "Markdown only" },
    ]);
  });

  it("collects each component (set) description once, non-empty only", () => {
    expect(r.items.filter((i) => i.source === "component")).toEqual([
      { source: "component", text: "Shows the free gift progress", nodeId: "I1:3;1", nodeName: "SuperListCell-GWP" },
      { source: "component", text: "New in or bestseller", nodeId: "I1:6;1", nodeName: "Badge" },
    ]);
  });

  it("has nothing when the REST response carries no annotations or descriptions", () => {
    expect(screenContext(frame("9:9", "Plain", 0, 0, 10, 10, [frame("9:10", "x", 0, 0, 1, 1)])).items).toEqual([]);
  });

  it("lists every id of the subtree", () => {
    expect(r.ids.has("I1:4;1")).toBe(true);
    expect(r.ids.has("101:1")).toBe(true);
  });
});

describe("matchComments", () => {
  const screens = [
    { key: "101-1", figmaNodeId: "101:1", frame: { x: 0, y: 0, width: 430, height: 932 }, ids: new Set(["101:1", "1:1"]) },
    { key: "101-2", figmaNodeId: "101:2", frame: { x: 500, y: 0, width: 430, height: 932 }, ids: new Set(["101:2"]) },
  ];
  const comments: FigmaComment[] = [
    { id: "c1", message: "Is this copy final?", user: { handle: "Ben" }, created_at: "2026-12-01T10:00:00Z", client_meta: { node_id: "1:1", node_offset: { x: 1, y: 2 } } },
    { id: "c2", message: "yes", parent_id: "c1", user: { handle: "Aimee" }, created_at: "2026-12-01T11:00:00Z" },
    { id: "c3", message: "Spacing?", user: { handle: "Anna" }, created_at: "2026-12-02T10:00:00Z", resolved_at: "2026-12-03T10:00:00Z", client_meta: { x: 600, y: 100 } },
    { id: "c4", message: "Outside", client_meta: { x: 2000, y: 100 } },
    { id: "c5", message: "Other node", client_meta: { node_id: "9:9" } },
  ];
  const out = matchComments(comments, screens);

  it("matches by node in the subtree and by point, with replies, author, date and resolved", () => {
    expect(out.get("101-1")).toEqual([
      { source: "comment", text: "Is this copy final? — Reply (Aimee): yes", nodeId: "1:1", author: "Ben", createdAt: "2026-12-01T10:00:00Z", resolved: false },
    ]);
    expect(out.get("101-2")).toEqual([
      { source: "comment", text: "Spacing?", nodeId: "101:2", author: "Anna", createdAt: "2026-12-02T10:00:00Z", resolved: true },
    ]);
    expect([...out.values()].flat()).toHaveLength(2);
  });
});

describe("mergeContext", () => {
  it("orders by source, trims, drops repeats and caps at 30 × 500", () => {
    const items: DesignContextItem[] = [
      { source: "comment", text: "c", nodeId: null },
      { source: "label", text: "  a   b \n\n\n\n c ", nodeId: "1" },
      { source: "note", text: "x".repeat(800), nodeId: "2" },
      { source: "note", text: "a b\n\nc", nodeId: "3" }, // same as the label after trimming
      ...Array.from({ length: 40 }, (_, i) => ({ source: "annotation" as const, text: `n${i}`, nodeId: `${i}` })),
    ];
    const ctx = mergeContext(null, "pdp", items);
    expect(ctx.items).toHaveLength(30);
    expect(ctx.items[0]).toEqual({ source: "label", text: "a b\n\nc", nodeId: "1" });
    expect(ctx.items[1].text).toHaveLength(500);
    expect(ctx.items[1].text.endsWith("…")).toBe(true);
    expect(ctx.items.some((i) => i.source === "comment")).toBe(false); // cut by the cap, comments come last
    expect(designContextSchema.parse(ctx)).toEqual(ctx);
  });

  it("takes section or heading from the category", () => {
    expect(placeOf(categories[0])).toEqual({ section: null, heading: "pdp (product display page)" });
    expect(placeOf(categories[1])).toEqual({ section: "Cart", heading: null });
    expect(placeOf(undefined)).toEqual({ section: null, heading: null });
  });
});

describe("comments call", () => {
  it("raises a 403 the build turns into a 'Comments skipped' warning", async () => {
    const client = new FigmaClient({
      token: "t0k",
      fileKey: "F",
      fetchImpl: async () => new Response("forbidden", { status: 403 }),
      sleep: async () => {},
    });
    const err = await client.comments().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(FigmaError);
    expect((err as FigmaError).status).toBe(403);
  });
});

describe("canvasContext (category notes)", () => {
  // Two categories side by side: pdp (heading at y 500) and cart (heading at y 500, x 2000); first rows at y 1000.
  const P1 = screen("301:1", 0, 1000);
  const P2 = screen("301:2", 530, 1000);
  const P3 = screen("301:3", 0, 2100, { include: false }); // second row, excluded
  const K1 = screen("301:4", 2000, 1000, { categoryKey: "c3" });
  const cats: DetectedCategory[] = [
    { key: "c1", name: "pdp (product display page)", order: 1, source: "heading" },
    { key: "c3", name: "cart", order: 3, source: "heading" },
    { key: "c2", name: "Cart", order: 2, source: "section" },
  ];
  const S1 = screen("301:5", 5000, 1000, { categoryKey: "c2" });
  const page: FigmaNode = frame("300:1", "Page", 0, 0, 0, 0, [], "CANVAS");
  page.children = [
    ...[P1, P2, P3, K1].map((s) => frame(s.figmaNodeId, s.key, s.frame.x, s.frame.y, 430, 932)),
    text("3:1", "pdp (product display page)", 20, 500),
    text("3:2", "cart", 2000, 500),
    frame("3:3", "Note", 0, 650, 900, 80, [text("3:4", "Editable via Support", 10, 660)], "INSTANCE"), // pdp column, between
    frame("3:5", "Note", 1800, 700, 600, 80, [text("3:6", "Editable via the CMS", 1810, 710)], "INSTANCE"), // spans both; cart overlap wins
    frame("3:7", "Note", 0, 950, 200, 40, [text("3:8", "Overlaps nothing, inside 300 px", 10, 955)], "INSTANCE"), // between: still category
    frame("3:9", "Note", 0, 1940, 200, 40, [text("3:10", "Below the first row", 10, 1945)], "INSTANCE"), // normal rule
    frame("3:11", "Note", 600, 1500, 200, 40, [text("3:12", "On P2", 610, 1505)], "INSTANCE"), // overlaps P2: normal rule
    frame("3:13", "Note", 0, 300, 200, 40, [text("3:14", "Above the heading", 10, 305)], "INSTANCE"), // not between
    {
      id: "400:1",
      name: "Cart",
      type: "SECTION",
      absoluteBoundingBox: { x: 4900, y: 0, width: 800, height: 3000 },
      children: [frame(S1.figmaNodeId, "CART", 5000, 1000, 430, 932), frame("4:1", "Note", 5000, 100, 300, 60, [text("4:2", "Section note", 5010, 110)], "INSTANCE")],
    },
  ];
  const out = canvasContext(page, [P1, P2, P3, K1, S1], cats);
  const cat = (key: string) => (out.get(key) ?? []).filter((i) => i.source === "category_note").map((i) => i.text);

  it("gives a note between the heading and the first row to every included screen of the category", () => {
    expect(cat("301-1")).toEqual(["Editable via Support", "Overlaps nothing, inside 300 px"]);
    expect(cat("301-2")).toEqual(["Editable via Support", "Overlaps nothing, inside 300 px"]);
    expect(out.has("301-3")).toBe(false);
    expect(out.get("301-1")!.find((i) => i.source === "category_note")).toMatchObject({ nodeId: "3:3", nodeName: "Note" });
  });

  it("picks the column with the largest horizontal overlap", () => {
    expect(cat("301-4")).toEqual(["Editable via the CMS"]);
    expect(cat("301-1")).not.toContain("Editable via the CMS");
  });

  it("keeps the normal rule for notes on a screen, below the first row or above the heading", () => {
    const notes = (key: string) => (out.get(key) ?? []).filter((i) => i.source === "note").map((i) => i.text);
    expect(notes("301-1")).toEqual(["Below the first row"]);
    expect(notes("301-2")).toEqual(["On P2"]);
    expect([...out.values()].flat().some((i) => i.text === "Above the heading")).toBe(false);
  });

  it("uses the section's top when a section category has no heading", () => {
    expect(cat("301-5")).toEqual(["Section note"]);
    expect(categoryColumns(page, [S1], cats)).toEqual([expect.objectContaining({ categoryKey: "c2", top: 0, firstRowY: 1000 })]);
  });
});

describe("sample package design notes", () => {
  it("carries a label, a note, an annotation and a component description that validate", async () => {
    const pkg = await buildSample();
    const read = (key: string) => annotationsSchema.parse(JSON.parse(String(pkg.files.get(`annotations/${key}.json`)))).designContext;
    expect(read("101-3")?.items).toEqual([expect.objectContaining({ source: "note", text: expect.stringContaining("Sale price") })]);
    expect(read("101-2")?.items).toEqual([expect.objectContaining({ source: "annotation", nodeName: "Get started" })]);
    expect(read("101-5")?.items.map((i) => i.source)).toEqual(["label", "category_note", "component"]);
    expect(read("101-6")?.items.map((i) => i.source)).toEqual(["category_note", "component"]);
    // The same GWP description on both CARTs: the app shows it once as a shared component note.
    expect(read("101-5")?.items.at(-1)?.text).toBe(read("101-6")?.items.at(-1)?.text);
    expect(read("101-1")).toEqual({ section: null, heading: "onboarding", items: [] });
  });
});

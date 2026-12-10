import { describe, expect, it } from "vitest";
import { edgeIndex, expandTree, treeSchema, type DesignTree } from "@shared/design-tree";
import { frameBoxOf, mappingFor, nodeAt, nodeForBox, nodeForClick, snapTargetBox, targetBoxOf } from "./targeting";

/** Card › Button (instance) › Close icon › Vector, Label (B16 targeting through the Align transform). */
const TREE: DesignTree = {
  v: 1,
  nodes: [
    { id: "1:10", p: -1, n: "Card", t: "FRAME", k: "container", b: [16, 100, 398, 200], s: { f: ["#FFFFFF"] } },
    { id: "I1:12", p: 0, n: "Button", t: "INSTANCE", k: "container", b: [32, 152, 200, 48], c: "Button", s: { f: ["#542338"] } },
    { id: "I1:12;5:1", p: 1, n: "Close icon", t: "INSTANCE", k: "icon", b: [48, 164, 24, 24], s: { f: ["#FFFFFF"] } },
    { id: "I1:12;5:2", p: 2, n: "Vector", t: "VECTOR", k: "shape", b: [52, 168, 16, 16], s: { f: ["#FFFFFF"] } },
    { id: "I1:12;5:3", p: 1, n: "Label", t: "TEXT", k: "text", b: [80, 164, 120, 24], s: { ff: "Gotham", fs: "Medium", sz: 14, lh: 16, ls: 0, col: "#FFFFFF" } },
  ],
};
const nodes = expandTree(treeSchema.parse(TREE));
const FRAME = { width: 430, height: 900 };
const ICON = 2;

describe("targeting (B16)", () => {
  it("a design point picks the icon; Cmd/Ctrl goes deeper, Alt to the parent", () => {
    const design = mappingFor("design", FRAME, null)!;
    const p = design.toFrame({ x: 60 / 430, y: 176 / 900 });
    expect(nodeAt(nodes, p, null)).toBe(ICON);
    expect(nodeForClick(nodes, p, null, { deeper: true })).toBe(3);
    expect(nodeForClick(nodes, p, null, { parent: true })).toBe(1);
    // A chosen level sticks while the point stays inside it, and is dropped outside.
    expect(nodeAt(nodes, p, 0)).toBe(0);
    expect(nodeAt(nodes, { x: 5, y: 5 }, 0)).toBeNull();
  });

  it("a build point maps through the saved alignment to the design node (via alignment)", () => {
    const shot = { width: 860, height: 1800, overlay: { dx: 10, dy: 20, scale: 1 } };
    const build = mappingFor("build", FRAME, shot)!;
    expect(build.approx).toBe(false);
    // The icon's centre (60, 176) sits at ((60−10)/430, (176−20)/900) on the shot.
    const n = { x: 50 / 430, y: 156 / 900 };
    expect(build.toFrame(n)).toEqual({ x: 60, y: 176 });
    expect(nodeAt(nodes, build.toFrame(n), null)).toBe(ICON);
    // Without the transform the same point lands elsewhere (on the label's left edge region → not the icon).
    const unaligned = mappingFor("build", FRAME, { ...shot, overlay: null })!;
    expect(unaligned.approx).toBe(true);
    expect(nodeAt(nodes, unaligned.toFrame(n), null)).not.toBe(ICON);
  });

  it("a scaled alignment maps boxes both ways", () => {
    const shot = { width: 860, height: 1800, overlay: { dx: -8, dy: 4, scale: 1.1 } };
    const build = mappingFor("build", FRAME, shot)!;
    const box = { x: 48, y: 164, w: 24, h: 24 };
    const back = frameBoxOf(build, targetBoxOf(build, box));
    expect(back.x).toBeCloseTo(48);
    expect(back.y).toBeCloseTo(164);
    expect(back.w).toBeCloseTo(24);
    expect(back.h).toBeCloseTo(24);
  });

  it("an unaligned shot of another shape can't be mapped", () => {
    expect(mappingFor("build", FRAME, { width: 860, height: 1000, overlay: null })).toBeNull();
    expect(mappingFor("build", FRAME, null)).toBeNull();
  });

  it("a drawn box selects the smallest containing node with alternatives", () => {
    const r = nodeForBox(nodes, { x: 34, y: 154, w: 190, h: 44 });
    expect(r.index).toBe(1);
    expect(r.alternatives[0]).toBe(0);
    // A box around the icon's vector resolves to the icon.
    expect(nodeForBox(nodes, { x: 53, y: 169, w: 10, h: 10 }).index).toBe(ICON);
  });

  it("box snapping works in screen px on the build shot too", () => {
    const shot = { width: 860, height: 1800, overlay: { dx: 0, dy: 0, scale: 1 } };
    const build = mappingFor("build", FRAME, shot)!;
    const edges = edgeIndex(nodes, FRAME);
    // A box 2 frame px off the button's edges; the stage is 430 screen px wide → 6 px tolerance = 6 frame px.
    const drawn = targetBoxOf(build, { x: 34, y: 150, w: 196, h: 52 });
    const s = snapTargetBox(build, edges, drawn, 6, 430);
    const f = frameBoxOf(build, s.box);
    expect(f.x).toBeCloseTo(32);
    expect(f.y).toBeCloseTo(152);
    expect(f.x + f.w).toBeCloseTo(232);
    expect(f.y + f.h).toBeCloseTo(200);
    expect(s.guides.x.length).toBe(2);
    // A tiny tolerance leaves it alone.
    expect(frameBoxOf(build, snapTargetBox(build, edges, drawn, 0.1, 430).box).x).toBeCloseTo(34);
  });
});

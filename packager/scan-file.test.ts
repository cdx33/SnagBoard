import { describe, expect, it } from "vitest";
import { detectScreens } from "./detect";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { freshnessProblem, parseScanFile, SCAN_FORMAT, ScanFileError } from "./scan-file";
import { packageFileName, scanFileName, slugify } from "./naming";
import { retryDelayMs, friendlyStatus } from "./figma-client";

function validScan() {
  const { root } = JSON.parse(readFileSync(join(__dirname, "fixtures/example-tree.json"), "utf8"));
  const r = detectScreens(root);
  return {
    format: SCAN_FORMAT,
    version: 1,
    createdAt: "2026-12-03T15:39:00.000Z",
    source: {
      figmaFileKey: "FauD41mOS2voUVbWCswK0q",
      figmaFileName: "Internal WIP - Sculpted by Aimee",
      rootNodeId: "100:11873",
      rootNodeName: "App Design v3",
      rootNodeType: "CANVAS",
      figmaUrl: "https://www.figma.com/design/FauD41mOS2voUVbWCswK0q/?node-id=100-11873",
      lastModified: "2026-12-02T14:49:20Z",
      version: "1",
    },
    options: { includeArchive: false, exclude: [], labelFrame: "TYPE", deviceWidth: null },
    ...r,
  };
}

describe("scan file", () => {
  it("accepts a scan made from the fixture", () => {
    expect(parseScanFile(validScan()).screens.length).toBe(105);
  });

  it("rejects edits that break it, with readable messages", () => {
    const scan = validScan();
    scan.screens[1].displayName = scan.screens[0].displayName;
    scan.screens[2].categoryKey = "nope";
    expect(() => parseScanFile(scan)).toThrow(ScanFileError);
    try {
      parseScanFile(scan);
    } catch (err) {
      expect(String(err)).toMatch(/names must be unique/);
      expect(String(err)).toMatch(/unknown category "nope"/);
    }
    expect(() => parseScanFile({ ...validScan(), format: "x" })).toThrow(/not valid/);
  });

  it("refuses a stale scan unless forced", () => {
    expect(freshnessProblem("2026-12-02T14:49:20Z", "2026-12-02T14:49:20Z", false)).toBeNull();
    const msg = freshnessProblem("2026-12-02T14:49:20Z", "2026-12-03T09:00:00Z", false);
    expect(msg).toContain("2026-12-02T14:49:20Z");
    expect(msg).toContain("2026-12-03T09:00:00Z");
    expect(msg).toContain("--force");
    expect(freshnessProblem("a", "b", true)).toBeNull();
  });
});

describe("naming and client helpers", () => {
  it("makes slugs and file names", () => {
    expect(slugify("Internal WIP - Sculpted by Aimee")).toBe("internal-wip-sculpted-by-aimee");
    expect(scanFileName("Internal WIP - Sculpted by Aimee", "App Design v3")).toBe("internal-wip-sculpted-by-aimee-app-design-v3.scan.json");
    expect(packageFileName("A&B", "Page 1", new Date("2026-12-03T14:05:00Z"))).toBe("a-and-b-page-1-20261203-1405.snagpkg.zip");
  });
  it("backs off and honours Retry-After", () => {
    expect(retryDelayMs(1, null)).toBe(1000);
    expect(retryDelayMs(3, null)).toBe(4000);
    expect(retryDelayMs(2, "7")).toBe(7000);
  });
  it("explains 401/403/404", () => {
    expect(friendlyStatus(403, "x")).toMatch(/no access/);
    expect(friendlyStatus(404, "node 1:2")).toMatch(/check the link/);
    expect(friendlyStatus(500, "x")).toBeNull();
  });
});

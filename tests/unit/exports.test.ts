import { describe, expect, it } from "vitest";
import { exportSchema } from "@shared/export-schema";
import { renderBrief } from "@/lib/exports/brief";
import { COMPARE_TILE_MAX_HEIGHT, compareLayout, tileRows } from "@/lib/exports/compare";
import { CROP_PADDING, cropPlan } from "@/lib/exports/crop";
import { CSV_COLUMNS, csvCell, renderCsv } from "@/lib/exports/csv";
import { countsLine, filterText, sortExportIssues, whereText } from "@/lib/exports/format";
import { buildExportJson } from "@/lib/exports/json";
import { exportSearch } from "@/lib/exports/links";
import { renderFeatures } from "@/lib/exports/features";
import { renderReport } from "@/lib/exports/report";
import { renderTasks } from "@/lib/exports/tasks";
import { DEFAULT_FILTERS } from "@/lib/dashboard/filters";
import { parseExportFilter } from "@/server/exports/query";
import { dataset, issues } from "./export-fixture";

describe("export.md (snag-report@10)", () => {
  it("matches the snapshot on a fixed dataset", () => {
    expect(renderReport(dataset())).toMatchSnapshot();
  });

  it("orders by category, screen position and issue number, and keeps the format markers", () => {
    const d = dataset();
    const sorted = sortExportIssues([...issues].reverse(), d.screens, d.categories);
    expect(sorted.map((i) => i.number)).toEqual([3, 12, 14, 20, 21]);
    const md = renderReport({ ...d, issues: sorted });
    expect(md).toContain("<!-- snag-report@10 -->");
    const order = [...md.matchAll(/^### SNAG-(\d+)/gm)].map((m) => Number(m[1]));
    expect(order).toEqual([3, 12, 14, 20, 21]);
    expect(md.indexOf("## onboarding")).toBeLessThan(md.indexOf("## pdp (product display page)"));
  });

  it("labels an attached Expected 'from Figma' and auto data 'unconfirmed' (B17)", () => {
    const md = renderReport(dataset());
    expect(md.match(/\*\*Expected \(/g)).toHaveLength(2);
    expect(md).toContain("- **Expected (from Figma):** Gotham Medium 14/14 · #542338 (Cherry Cocoa)");
    expect(md).toContain("- **Expected (unconfirmed):** 24×24 · fill #542338 (Cherry Cocoa)");
    expect(md).not.toContain("design specs");
  });

  it("shows the Type line only when the issue has a type", () => {
    const md = renderReport(dataset());
    expect(md.match(/\*\*Type:\*\*/g)).toHaveLength(1);
    expect(md).toContain("- **Type:** Colour");
  });

  it("says so when nothing matches", () => {
    expect(renderReport(dataset({ issues: [] }))).toContain("No issues match this filter.");
  });

  it("marks duplicates and their original, and leaves duplicates out of the counts (SPEC §5)", () => {
    const md = renderReport(dataset());
    expect(md).toContain("- **Duplicate of:** SNAG-20");
    expect(md).toContain("- **Duplicates:** SNAG-21");
    expect(md).toContain("- Counts: 4 open");
  });

  it("leaves duplicates out of the Jira CSV", () => {
    const csv = renderCsv(dataset());
    expect(csv).toContain("SNAG-20");
    expect(csv).not.toContain("SNAG-21");
  });

  it("lists every issue's platforms with their status, the assignee, and platform links", () => {
    const md = renderReport(dataset());
    expect(md).toContain("- Platforms: iOS, Android");
    expect(md).toContain("- **Platforms:** iOS open (last confirmed: round 2) · Android resolved");
    expect(md).toContain("- **Assignee:** Ben");
    expect(md).toContain("/s/101-2?issue=12&platform=ios");
    expect(md).toContain("/issues/12/crop.png?platform=ios");
  });

  it("with a platform filter, counts and links use that platform", () => {
    const d = dataset({ filter: { ...dataset().filter, status: ["open", "resolved"], platform: "android" } });
    const md = renderReport({ ...d, issues: d.issues.filter((i) => i.platforms.some((p) => p.platform === "android")) });
    expect(md).toContain("platform=android");
    expect(md).toContain("- Counts: 1 open · 1 resolved");
    expect(md).toContain("/s/101-3?issue=20&platform=android");
  });
});

describe("hidden duplicate screens (B17)", () => {
  const hiddenScreens = [{ key: "101-9", displayName: "PDP copy", stateLabel: "sale", duplicateOf: "101-2", duplicateOfName: "PDP", note: null, markedAt: "2026-12-10T10:00:00.000Z", markedBy: "Anna" }];
  it("export.md lists them once after the header, and nothing when there are none", () => {
    expect(renderReport(dataset())).not.toContain("Hidden duplicate screens");
    const md = renderReport({ ...dataset(), hiddenScreens });
    expect(md.match(/## Hidden duplicate screens/g)).toHaveLength(1);
    expect(md).toMatch(/- PDP copy \(state: sale\) → duplicate of PDP · https:\/\/\S+\/s\/101-9\n/);
    expect(md.indexOf("## Hidden duplicate screens")).toBeLessThan(md.indexOf("### SNAG-"));
  });
  it("export.json has hiddenScreens[] with a step URL", () => {
    const json = exportSchema.parse(JSON.parse(JSON.stringify(buildExportJson({ ...dataset(), hiddenScreens }))));
    expect(json.hiddenScreens).toEqual([{ ...hiddenScreens[0], stepUrl: expect.stringMatching(/\/s\/101-9$/) }]);
    expect(exportSchema.parse(JSON.parse(JSON.stringify(buildExportJson(dataset())))).hiddenScreens).toEqual([]);
  });
});

describe("export.csv (Jira)", () => {
  it("matches the snapshot on a fixed dataset", () => {
    expect(renderCsv(dataset())).toMatchSnapshot();
  });

  it("has a BOM, CRLF line ends, the SPEC columns and the Jira priority mapping", () => {
    const csv = renderCsv(dataset());
    expect(csv.startsWith("﻿")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe(CSV_COLUMNS.join(","));
    expect(CSV_COLUMNS).toEqual([
      "Summary",
      "Description",
      "Priority",
      "Component",
      "Labels",
      "Labels",
      "Labels",
      "Labels",
      "Snag ID",
      "Platform",
      "Feature",
      "Screen",
      "Figma link",
      "Snag link",
      "Image link",
      "Proposal link",
    ]);
    expect(csv).toContain(",High,,snag-abc234defghj-14,ios,,,SNAG-14,iOS,,");
    expect(csv).toContain(',Medium,Colour,snag-abc234defghj-12,ios,android,feature-sale-price,SNAG-12,"iOS, Android",Sale price,');
    expect(csv).toContain(",Low,,snag-abc234defghj-3,ios,,,SNAG-3,iOS,,");
  });

  it("escapes quotes, commas and line breaks", () => {
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("a\nb")).toBe('"a\nb"');
    expect(csvCell("plain")).toBe("plain");
  });

  it("neutralises cells a spreadsheet would run as a formula", () => {
    expect(csvCell("=SUM(1+1)")).toBe("'=SUM(1+1)");
    expect(csvCell("@cmd")).toBe("'@cmd");
    expect(csvCell("-5 px")).toBe("'-5 px");
  });
});

describe("export.json (snag-export@9)", () => {
  it("validates against the schema", () => {
    const parsed = exportSchema.safeParse(buildExportJson(dataset()));
    expect(parsed.error?.issues).toBeUndefined();
    expect(parsed.success).toBe(true);
  });

  it("round-trips through JSON and carries screens with URLs, the build shot, replies and counts", () => {
    const json = exportSchema.parse(JSON.parse(JSON.stringify(buildExportJson(dataset()))));
    expect(json.screens).toHaveLength(3);
    const pdp = json.screens.find((s) => s.key === "101-2")!;
    expect(json.format).toBe("snag-export@9");
    expect(json.project.platforms).toEqual(["ios", "android"]);
    expect(pdp.buildShots.ios?.url).toContain("/build/101-2-ios-1.png");
    expect(pdp.buildShots.android).toBeNull();
    expect(pdp.reviewed).toEqual({ ios: true, android: false });
    expect(pdp.compareUrls.ios).toEqual([`https://snag.example.com/api/p/abc234defghj/s/101-2/compare.png?tile=1&platform=ios`]);
    expect(json.screens.find((s) => s.key === "101-3")!.compareUrls.ios).toHaveLength(Math.ceil(((4228 * 2 * 600) / 860) / COMPARE_TILE_MAX_HEIGHT));
    const i12 = json.issues.find((i) => i.number === 12)!;
    expect(i12.replies).toHaveLength(2);
    expect(i12.assignee).toBe("Ben");
    expect(i12.platforms.map((p) => [p.platform, p.status])).toEqual([
      ["ios", "open"],
      ["android", "resolved"],
    ]);
    expect(i12.links.crop.android).toBe("https://snag.example.com/api/p/abc234defghj/issues/12/crop.png?platform=android");
    expect(json.counts.byPlatform.android?.open).toBe(1);
    expect(json.issues.find((i) => i.number === 14)!.buildShotUrl).toContain("/build/");
    expect(json.counts.suggested).toBe(2);
    expect(i12.feature).toEqual({ key: "sale-price", name: "Sale price", kind: "feature" });
    expect(json.issues.find((i) => i.number === 3)!.feature).toBeNull();
    const gwp = json.features.find((f) => f.key === "gwp")!;
    expect(gwp.platforms.ios).toEqual({ status: "works", statesChecked: 3, statesTotal: 3, checked: ["Not reached", "Reached", "Redeemed"] });
    expect(gwp.platforms.android).toMatchObject({ status: "not_checked", statesChecked: 1, statesTotal: 3 });
  });
});

describe("features.md (snag-features@1)", () => {
  it("matches the snapshot on a fixed dataset", () => {
    expect(renderFeatures(dataset())).toMatchSnapshot();
  });

  it("shows coverage, groups by kind and lists open issues and missing states", () => {
    const md = renderFeatures(dataset());
    expect(md).toContain("<!-- snag-features@1 -->");
    expect(md).toContain("- Coverage: iOS 3 / 3 checked · Android 1 / 3 checked");
    expect(md.indexOf("## Features")).toBeLessThan(md.indexOf("## Integrations"));
    expect(md).toContain("- **States:** iOS 3 / 3 · Android 1 / 3 (not checked: Not reached, Redeemed)");
    expect(md).toContain("- **Open issues:** SNAG-12");
    expect(md).toContain("### Recharge (Recharge)");
    expect(md).toContain("- **Screens:** not detected on a screen");
    expect(md).toContain("- **Notes:** Test with an empty cart too.");
    expect(renderFeatures({ ...dataset(), features: [] })).toContain("No features in this project yet.");
  });
});

describe("element (B16): path, node id, Figma node link and spec from Figma", () => {
  const nodeLink = "https://www.figma.com/design/FILE/?node-id=I101-541%3B12-3";
  it("puts the element lines in the report, tasks, CSV and JSON", () => {
    const d = dataset();
    const md = renderReport(d);
    expect(md).toContain(`- **Element:** Header › Logo (icon · 24×24) · node \`I101:541;12:3\` · [Figma node](${nodeLink})`);
    expect(md).toContain("- **Element spec (from Figma):** 24×24 · fill #542338 (Cherry Cocoa) · component Icon/Logo (Size=24)");
    expect(md).toContain("- **Parent (from Figma):** Header · auto layout horizontal · padding 8/16/8/16 · gap 12 · align space between / center");
    // Issues without a node keep the typed name.
    expect(md).toContain("- **Element:** Price");
    const tasks = renderTasks(d);
    expect(tasks).toContain("Element: Header › Logo (icon · 24×24)");
    expect(tasks).not.toContain("I101:541;12:3"); // no node id; the Figma layer link only when chosen
    // Fix with Venn proposal shows attached specs only — no Element spec line.
    expect(tasks).not.toContain("Element spec (from Figma)");
    const csv = renderCsv(d);
    expect(csv).toContain(`Figma node: ${nodeLink}`);
    expect(csv).toContain("Element spec (from Figma): 24×24 · fill #542338 (Cherry Cocoa)");
    const json = exportSchema.parse(JSON.parse(JSON.stringify(buildExportJson(d))));
    const i3 = json.issues.find((i) => i.number === 3)!;
    expect(i3.element?.nodeId).toBe("I101:541;12:3");
    expect(i3.element?.path).toBe("Header › Logo");
    expect(i3.element?.spec?.fills?.[0]?.hex).toBe("#542338");
    expect(i3.links.figmaNode).toBe(nodeLink);
    expect(json.issues.find((i) => i.number === 12)!.links.figmaNode).toBeNull();
  });

  it("names the typed element when it differs from the node", () => {
    const d = dataset();
    const md = renderReport({ ...d, issues: d.issues.map((i) => (i.number === 3 ? { ...i, elementName: "Brand mark" } : i)) });
    expect(md).toContain("- **Element:** Brand mark — Header › Logo (icon · 24×24)");
  });
});

describe("report and tasks feature line", () => {
  it("prints the feature with its Jira label", () => {
    expect(renderReport(dataset())).toContain("- **Feature:** Sale price (feature) · label feature-sale-price");
  });
});

describe("brief.md", () => {
  it("matches the snapshot on a fixed dataset", () => {
    expect(renderBrief(dataset())).toMatchSnapshot();
  });

  it("lists every screen with its URLs and contains no instructions to the reader", () => {
    const md = renderBrief(dataset());
    for (const key of ["101-1", "101-2", "101-3"]) {
      expect(md).toContain(`/p/abc234defghj/s/${key}`);
      expect(md).toContain(`/api/p/abc234defghj/s/${key}/compare.png?tile=1`);
      expect(md).toContain(`/annotations/${key}.json`);
    }
    expect(md).not.toMatch(/\b(you should|please|must|make sure|do not|don't)\b/i);
  });
});

describe("helpers", () => {
  it("formats positions, counts and filters", () => {
    expect(whereText({ target: "design", shape: "pin", x: 0.41, y: 0.12, w: null, h: null })).toBe("design pin at 41% / 12%");
    expect(whereText({ target: "build", shape: "box", x: 0.05, y: 0.14, w: 0.4, h: 0.03 })).toBe("build shot box at 5% / 14% (40% × 3%)");
    expect(countsLine(issues)).toBe("4 open (P1 2 · P2 1 · P3 1)");
    expect(countsLine([])).toBe("0 issues");
    expect(filterText(dataset().filter)).toBe("status=open");
    expect(
      filterText({
        status: ["open", "resolved"],
        severity: ["P1"],
        type: ["colour", "none"],
        category: "c2",
        round: 2,
        source: "claude",
        hasJira: false,
        platform: "android",
        assignee: "Ben",
        feature: ["gwp", "none"],
        numbers: [3, 12],
      }),
    ).toBe(
      "status=open,resolved · severity=P1 · type=colour,none · category=c2 · round=2 · source=claude · hasJira=false · platform=android · assignee=Ben · feature=gwp,none · numbers=3,12",
    );
  });

  it("builds export links from the dashboard filters (never exporting suggestions)", () => {
    expect(exportSearch(DEFAULT_FILTERS)).toBe("?status=open");
    expect(exportSearch({ ...DEFAULT_FILTERS, status: "suggested" })).toBe("?status=open");
    expect(exportSearch({ ...DEFAULT_FILTERS, status: "all", severity: "P1", hasJira: false, round: 2 })).toBe("?status=all&severity=P1&round=2&hasJira=false");
    expect(exportSearch({ ...DEFAULT_FILTERS, platform: "ios", assignee: "Ben" }, [3, 12])).toBe("?platform=ios&status=open&assignee=Ben&numbers=3%2C12");
  });
});

describe("shared filter parser", () => {
  const parse = (q: string) => parseExportFilter(new URLSearchParams(q));

  it("defaults to status=open", () => {
    expect(parse("")).toMatchObject({ status: ["open"], severity: null, hasJira: null });
  });

  it("reads every SPEC filter", () => {
    expect(parse("platform=android&assignee=Ben&numbers=3,12&status=open")).toMatchObject({ platform: "android", assignee: "Ben", numbers: [3, 12] });
    expect(parse("status=open,resolved&severity=P1,P2&category=c2&round=2&source=claude&hasJira=false")).toMatchObject({
      status: ["open", "resolved"],
      severity: ["P1", "P2"],
      category: "c2",
      round: 2,
      source: "claude",
      hasJira: false,
    });
  });

  it("never exports suggestions", () => {
    expect(parse("status=all").status).toEqual(["open", "resolved", "wont_fix"]);
    expect(parse("status=suggested,open").status).toEqual(["open"]);
    expect(parse("status=suggested").status).toEqual([]);
  });

  it("rejects bad values with a 400", () => {
    expect(() => parse("severity=P9")).toThrowError(/severity/);
  });
});

describe("compare geometry", () => {
  it("is one tile for a phone screen and slices long screens at 1600 px", () => {
    expect(compareLayout({ w: 860, h: 1864 }, null)).toEqual({ totalHeight: 1300, tileCount: 1 });
    const long = compareLayout({ w: 860, h: 8456 }, null);
    expect(long.tileCount).toBe(Math.ceil(long.totalHeight / 1600));
    expect(tileRows(long.totalHeight, 1)).toEqual({ top: 0, height: 1600 });
    const last = tileRows(long.totalHeight, long.tileCount);
    expect(last.top + last.height).toBe(long.totalHeight);
  });

  it("uses the taller of design and build shot", () => {
    expect(compareLayout({ w: 860, h: 1864 }, { width: 600, height: 4000 }).totalHeight).toBe(4000);
  });
});

describe("crop geometry", () => {
  it("cuts a box plus 40 px padding and keeps the marker inside the region", () => {
    const { region, marker } = cropPlan({ x: 0.2, y: 0.3, w: 0.5, h: 0.2 }, { w: 860, h: 2000 }, 2);
    expect(region).toEqual({ left: 132, top: 560, width: 430 + 2 * CROP_PADDING, height: 400 + 2 * CROP_PADDING });
    expect(marker).toEqual({ kind: "box", left: 172 - 132, top: 600 - 560, width: 430, height: 400 });
  });

  it("cuts 600×600 design px around a pin (×scale, plus padding) and shifts at the edges", () => {
    const mid = cropPlan({ x: 0.5, y: 0.5, w: null, h: null }, { w: 3000, h: 8456 }, 2);
    expect(mid.region.width).toBe(600 * 2 + 2 * CROP_PADDING);
    expect(mid.region.height).toBe(600 * 2 + 2 * CROP_PADDING);
    const corner = cropPlan({ x: 0.01, y: 0.001, w: null, h: null }, { w: 3000, h: 8456 }, 2);
    expect(corner.region.left).toBe(0);
    expect(corner.region.top).toBe(0);
    expect(corner.marker).toMatchObject({ kind: "pin" });
  });

  it("uses the whole width when the screen is narrower than the pin area", () => {
    const { region } = cropPlan({ x: 0.5, y: 0.5, w: null, h: null }, { w: 860, h: 8456 }, 2);
    expect(region.left).toBe(0);
    expect(region.width).toBe(860);
  });

  it("widens tiny boxes and never leaves the image", () => {
    const { region } = cropPlan({ x: 0.99, y: 0.99, w: 0.01, h: 0.01 }, { w: 860, h: 1864 }, 2);
    expect(region.left + region.width).toBeLessThanOrEqual(860);
    expect(region.top + region.height).toBeLessThanOrEqual(1864);
    expect(region.width).toBeGreaterThanOrEqual(200);
  });
});

describe("proposal link (B19) in the report, tasks, CSV and JSON", () => {
  it("shows the link where it is set and nothing where it isn't", () => {
    const url = "https://store-editor.example.com/proposals/abc123";
    const d = dataset({ issues: issues.map((i) => (i.number === 12 ? { ...i, proposalUrl: url } : i)) });
    const md = renderReport(d);
    expect(md).toContain(`- **Proposal:** ${url}`);
    expect(md.match(/\*\*Proposal:\*\*/g)).toHaveLength(1);
    expect(renderTasks(d)).toContain(`  Proposal: ${url}`);
    const csv = renderCsv(d).slice(1).split("\r\n");
    expect(csv.find((l) => l.includes("SNAG-12"))!.endsWith(`,${url}`)).toBe(true);
    const json = exportSchema.parse(JSON.parse(JSON.stringify(buildExportJson(d))));
    expect(json.issues.find((i) => i.number === 12)!.proposalUrl).toBe(url);
    expect(json.issues.find((i) => i.number === 3)!.proposalUrl).toBeNull();
  });
});

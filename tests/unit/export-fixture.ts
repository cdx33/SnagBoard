import type { Platform } from "@shared/constants";
import type { DesignContext } from "@shared/design-context";
import type { IssuePlatformDto } from "@/lib/issues/platforms";
import type { ExportDataset, ExportFeature, ExportIssue, ExportScreen, ExportShot } from "@/lib/exports/types";

/** A fixed dataset for the export snapshot tests: 2 categories, 3 screens, 4 issues. */
export const APP = "https://snag.example.com";

const screen = (key: string, step: number, categoryKey: string, name: string, state: string | null, h: number, shot: ExportShot | null): ExportScreen => ({
  key,
  displayName: name,
  stateLabel: state,
  categoryKey,
  step,
  figmaNodeId: key.replace("-", ":"),
  figmaLink: `https://www.figma.com/design/FILE/?node-id=${key}`,
  frameW: 430,
  frameH: h,
  imageUrl: `https://blob.example.com/projects/p1/screens/${key}.webp`,
  imageW: 860,
  imageH: h * 2,
  thumbUrl: `https://blob.example.com/projects/p1/thumbs/${key}.webp`,
  annotationsUrl: `https://blob.example.com/projects/p1/annotations/${key}.json`,
  variantKind: null,
  reviewed: { ios: step < 3, android: step < 2 },
  buildShots: { ios: shot, android: null },
});

const shot: ExportShot = { id: "shot-1", platform: "ios", url: "https://blob.example.com/projects/p1/build/101-2-ios-1.png", width: 1290, height: 2796, round: 2, uploadedBy: "Anna", createdAt: "2026-12-02T10:00:00.000Z" };

/** Design notes on the PDP (B15): every source, one long note. */
export const pdpNotes: DesignContext = {
  section: null,
  heading: "pdp (product display page)",
  items: [
    { source: "label", text: "Sale states: on sale / full price", nodeId: "101:4100" },
    { source: "note", text: "Sale price: the price turns red and shows the old price.\nOld price is struck through.", nodeId: "101:4680", nodeName: "Note" },
    { source: "annotation", text: "Tap opens the size guide", nodeId: "101:551", nodeName: "Size chip" },
    { source: "component", text: "Shows the free gift progress", nodeId: "I101:540;12:3", nodeName: "SuperListCell-GWP" },
    { source: "comment", text: "Is this copy final? — Reply (Aimee): yes", nodeId: "101:2", author: "Ben", createdAt: "2026-12-01T10:00:00Z", resolved: true },
    { source: "note", text: "x".repeat(300), nodeId: "101:4690", nodeName: "Note" },
  ],
};

export const screens: ExportScreen[] = [
  screen("101-1", 1, "c1", "SPLASH", null, 932, null),
  { ...screen("101-2", 2, "c2", "PDP - DEFAULT", "Default", 932, shot), designContext: pdpNotes },
  screen("101-3", 3, "c2", "CART", null, 4228, null),
];

const on = (platform: Platform, status: IssuePlatformDto["status"], lastConfirmedRound: number | null, resolved?: { at: string; by: string }): IssuePlatformDto => ({
  platform,
  status,
  resolvedAt: resolved?.at ?? null,
  resolvedBy: resolved?.by ?? null,
  lastConfirmedRound,
  place: null,
});

const issue = (n: number, over: Partial<ExportIssue>): ExportIssue => ({
  number: n,
  screenKey: "101-2",
  target: "design",
  buildShotId: null,
  buildPlatform: null,
  shape: "pin",
  x: 0.41,
  y: 0.12,
  w: null,
  h: null,
  elementName: "Price",
  body: "Price shows in black in the app; design uses Cherry Cocoa.",
  severity: "P2",
  status: "open",
  source: "human",
  roundCreated: 1,
  platforms: [on("ios", "open", 2)],
  jiraKey: null,
  proposalUrl: null,
  assignee: null,
  type: null,
  expectedSpecs: null,
  autoData: null,
  element: null,
  visualFacts: null,
  measured: null,
  feature: null,
  duplicateOf: null,
  duplicates: [],
  lastSentAt: null,
  lastSentTo: null,
  authorName: "Anna",
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
  replies: [],
  expected: null,
  expectedConfirmed: false,
  ...over,
});

export const issues: ExportIssue[] = [
  issue(3, {
    screenKey: "101-1",
    elementName: "Logo",
    body: "Logo is 20 px too low",
    severity: "P3",
    shape: "box",
    x: 0.3,
    y: 0.4,
    w: 0.4,
    h: 0.1,
    roundCreated: 2,
    platforms: [on("ios", "open", null)],
    // B17: an Expected attached automatically before B17, not confirmed yet.
    expectedSpecs: { kind: "layer", nodeKind: "icon", nodeId: "I101:541;12:3", name: "Logo", box: { x: 120, y: 300, w: 24, h: 24 }, fill: { hex: "#542338", name: "Cherry Cocoa" } },
    expected: "24×24 · fill #542338 (Cherry Cocoa)",
    autoData: { expected: true },
    // B16: picked on the design tree (an icon inside an instance).
    element: {
      v: 1,
      source: "hover",
      nodeId: "I101:541;12:3",
      name: "Logo",
      path: "Header › Logo",
      type: "INSTANCE",
      kind: "icon",
      box: { x: 120, y: 300, w: 24, h: 24 },
      componentName: "Icon/Logo",
      variant: { Size: "24" },
      spec: { fills: [{ hex: "#542338", name: "Cherry Cocoa" }] },
      parent: {
        nodeId: "101:540",
        name: "Header",
        autoLayout: { direction: "horizontal", padding: { top: 8, right: 16, bottom: 8, left: 16 }, gap: 12, primaryAlign: "SPACE_BETWEEN", counterAlign: "CENTER" },
      },
    },
  }),
  issue(12, {
    platforms: [on("ios", "open", 2), on("android", "resolved", null, { at: "2026-12-02T12:00:00.000Z", by: "Ben" })],
    assignee: "Ben",
    type: "colour",
    feature: { key: "sale-price", name: "Sale price", kind: "feature" },
    expectedSpecs: {
      kind: "text",
      nodeId: "1:2",
      name: "Price",
      box: { x: 160, y: 100, w: 80, h: 20 },
      font: { family: "Gotham", style: "Medium", weight: 500, size: 14, lineHeightPx: 14, letterSpacingPx: 0 },
      color: "#542338",
      colorName: "Cherry Cocoa",
      styleName: null,
    },
    expected: "Gotham Medium 14/14 · #542338 (Cherry Cocoa)",
    expectedConfirmed: true,
    replies: [
      { authorName: "Ben", body: "Checked on build 1.4.1", createdAt: "2026-12-02T11:00:00.000Z" },
      { authorName: "Anna", body: 'Still there on build 1.4.2\nSame as before', createdAt: "2026-12-03T08:00:00.000Z" },
    ],
  }),
  issue(14, {
    target: "build",
    buildShotId: "shot-1",
    buildPlatform: "ios",
    shape: "box",
    x: 0.05,
    y: 0.14,
    w: 0.4,
    h: 0.03,
    elementName: 'Title, "Hero"',
    body: 'Title is too big,\nand the "quote" must be escaped.\n\n=SUM(1+1) is not a formula',
    severity: "P1",
    jiraKey: "ABC-123",
    proposalUrl: null,
    source: "claude",
    roundCreated: 2,
    platforms: [on("ios", "open", 2)],
  }),
  issue(20, { screenKey: "101-3", elementName: "Checkout button", body: "Button label is missing", severity: "P1", roundCreated: 2, platforms: [on("ios", "open", null), on("android", "open", null)], duplicates: [21] }),
  issue(21, { screenKey: "101-3", elementName: "Checkout CTA", body: "No text on the checkout button", severity: "P2", roundCreated: 2, platforms: [on("ios", "open", null)], duplicateOf: 20 }),
];

export const features: ExportFeature[] = [
  {
    key: "sale-price",
    name: "Sale price",
    kind: "feature",
    vendor: null,
    statesToCheck: [],
    platforms: { ios: { status: "has_issues", statesChecked: [] }, android: { status: "works", statesChecked: [] } },
    screens: ["101-2"],
    openIssues: [12],
    assignee: null,
    notes: null,
  },
  {
    key: "gwp",
    name: "GWP",
    kind: "feature",
    vendor: null,
    statesToCheck: ["Not reached", "Reached", "Redeemed"],
    platforms: { ios: { status: "works", statesChecked: ["Not reached", "Reached", "Redeemed"] }, android: { status: "not_checked", statesChecked: ["Reached"] } },
    screens: ["101-3"],
    openIssues: [],
    assignee: "Ben",
    notes: "Test with an empty cart too.\nSecond line",
  },
  {
    key: "recharge",
    name: "Recharge",
    kind: "integration",
    vendor: "Recharge",
    statesToCheck: ["One-time purchase", "Subscribe"],
    platforms: { ios: { status: "not_in_build", statesChecked: [] }, android: { status: "not_checked", statesChecked: [] } },
    screens: [],
    openIssues: [],
    assignee: null,
    notes: null,
  },
];

export function dataset(over: Partial<ExportDataset> = {}): ExportDataset {
  return {
    exportedAt: new Date("2026-12-03T14:20:00.000Z"),
    appUrl: APP,
    filter: { status: ["open"], severity: null, type: null, category: null, round: null, source: null, hasJira: null, platform: null, assignee: null, feature: null, numbers: null },
    project: {
      slug: "abc234defghj",
      name: "Sample app — App Design",
      status: "ready",
      currentRound: 2,
      platforms: ["ios", "android"],
      firstPassCompletedAt: "2026-12-01T12:00:00.000Z",
      figmaUrl: "https://www.figma.com/design/FILE/?node-id=100-1",
      figmaFileKey: "FILE",
      figmaFileName: "Sample app",
      device: { width: 430, viewportHeight: 932 },
    },
    counts: {
      open: 4,
      persisting: 2,
      notRechecked: 1,
      newThisRound: 3,
      resolved: 5,
      resolvedThisRound: 1,
      wontFix: 0,
      suggested: 2,
      bySeverity: { P1: 2, P2: 1, P3: 1 },
      byPlatform: {
        ios: { open: 4, persisting: 2, notRechecked: 1, newThisRound: 3, resolved: 5, resolvedThisRound: 1, wontFix: 0, suggested: 2 },
        android: { open: 1, persisting: 0, notRechecked: 1, newThisRound: 1, resolved: 1, resolvedThisRound: 1, wontFix: 0, suggested: 0 },
      },
    },
    categories: [
      { key: "c1", name: "onboarding" },
      { key: "c2", name: "pdp (product display page)" },
    ],
    screens,
    issues,
    features,
    ...over,
  };
}

import type { ExportDataset, ExportIssue, ExportScreen } from "@/lib/exports/types";

/** A fixed dataset for the export snapshot tests: 2 categories, 3 screens, 4 issues. */
export const APP = "https://snag.example.com";

const screen = (key: string, step: number, categoryKey: string, name: string, state: string | null, h: number, shot: ExportScreen["buildShot"]): ExportScreen => ({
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
  reviewed: step < 3,
  buildShot: shot,
});

const shot = { id: "shot-1", url: "https://blob.example.com/projects/p1/build/101-2-1.png", width: 1290, height: 2796, round: 2, uploadedBy: "Anna", createdAt: "2026-12-02T10:00:00.000Z" };

export const screens: ExportScreen[] = [
  screen("101-1", 1, "c1", "SPLASH", null, 932, null),
  screen("101-2", 2, "c2", "PDP - DEFAULT", "Default", 932, shot),
  screen("101-3", 3, "c2", "CART", null, 4228, null),
];

const issue = (n: number, over: Partial<ExportIssue>): ExportIssue => ({
  number: n,
  screenKey: "101-2",
  target: "design",
  buildShotId: null,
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
  lastConfirmedRound: 2,
  jiraKey: null,
  authorName: "Anna",
  resolvedAt: null,
  resolvedBy: null,
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
  replies: [],
  expected: null,
  ...over,
});

export const issues: ExportIssue[] = [
  issue(3, { screenKey: "101-1", elementName: "Logo", body: "Logo is 20 px too low", severity: "P3", shape: "box", x: 0.3, y: 0.4, w: 0.4, h: 0.1, roundCreated: 2, lastConfirmedRound: null }),
  issue(12, {
    expected: "Gotham Medium 14/14 · #542338 (Cherry Cocoa)",
    replies: [
      { authorName: "Ben", body: "Checked on build 1.4.1", createdAt: "2026-12-02T11:00:00.000Z" },
      { authorName: "Anna", body: 'Still there on build 1.4.2\nSame as before', createdAt: "2026-12-03T08:00:00.000Z" },
    ],
  }),
  issue(14, {
    target: "build",
    buildShotId: "shot-1",
    shape: "box",
    x: 0.05,
    y: 0.14,
    w: 0.4,
    h: 0.03,
    elementName: 'Title, "Hero"',
    body: 'Title is too big,\nand the "quote" must be escaped.\n\n=SUM(1+1) is not a formula',
    severity: "P1",
    jiraKey: "ABC-123",
    source: "claude",
    roundCreated: 2,
    lastConfirmedRound: 2,
  }),
  issue(20, { screenKey: "101-3", elementName: "Checkout button", body: "Button label is missing", severity: "P1", roundCreated: 2, lastConfirmedRound: null }),
];

export function dataset(over: Partial<ExportDataset> = {}): ExportDataset {
  return {
    exportedAt: new Date("2026-12-03T14:20:00.000Z"),
    appUrl: APP,
    filter: { status: ["open"], severity: null, category: null, round: null, source: null, hasJira: null },
    project: {
      slug: "abc234defghj",
      name: "Sample app — App Design",
      status: "ready",
      currentRound: 2,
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
    },
    categories: [
      { key: "c1", name: "onboarding" },
      { key: "c2", name: "pdp (product display page)" },
    ],
    screens,
    issues,
    ...over,
  };
}

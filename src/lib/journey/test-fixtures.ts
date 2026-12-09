import type { JourneyInput, JourneyPlatformInput } from "./types";

/** Test inputs for the journey rules (stages.test.ts, next-step.test.ts). */

/** A fresh round-1 iOS project with 4 screens and nothing done: the base every case changes. */
export function platformInput(over: Partial<JourneyPlatformInput> = {}): JourneyPlatformInput {
  return {
    platform: "ios",
    reviewed: 0,
    firstUnreviewed: "101-1",
    required: 4,
    requiredDone: 0,
    firstMissing: "101-1",
    spot: 0,
    spotDone: 0,
    recheckTotal: 0,
    recheckDone: 0,
    recheckFirst: null,
    ...over,
  };
}

type Over = Omit<Partial<JourneyInput>, "issues" | "features" | "marks"> & {
  issues?: Partial<JourneyInput["issues"]>;
  features?: Partial<JourneyInput["features"]>;
  marks?: Partial<JourneyInput["marks"]>;
};

export function journeyInput(over: Over = {}): JourneyInput {
  return {
    slug: "abcdefghijkm",
    round: 1,
    platforms: [platformInput()],
    screens: 4,
    importedAt: "2026-12-03T10:00:00.000Z",
    firstPassDone: false,
    isTeam: true,
    readOnly: false,
    ...over,
    issues: { suggested: 0, open: 0, openP1P2: 0, unconfirmedP1P2: 0, notHandedOff: 0, ...over.issues },
    features: { detected: true, count: 5, unmapped: 2, notChecked: 5, ...over.features },
    marks: { featuresSkipped: false, featuresDone: false, handedOff: false, ...over.marks },
  };
}

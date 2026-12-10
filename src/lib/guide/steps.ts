/** Getting started guide (SPEC §8.6): the 7 steps. Pure data + navigation helpers. */

export const GUIDE_STEP_IDS = ["prepare", "integrations", "package", "import", "snag", "claude", "rounds"] as const;
export type GuideStepId = (typeof GUIDE_STEP_IDS)[number];

export type GuideWhere = "Snagboard" | "Claude Code" | "Claude" | "Figma";

export interface GuideStep {
  id: GuideStepId;
  title: string;
  /** What & why: two short lines. */
  what: [string, string];
  where: GuideWhere[];
  /** Numbered instructions. */
  how: string[];
  doneWhen: string;
}

export const FIGMA_TOKEN_SCOPES = "File content: Read-only · current_user: Read";

export const GUIDE_STEPS: readonly GuideStep[] = [
  {
    id: "prepare",
    title: "Prepare",
    what: ["Get the link to the Figma page with the app's screens, and a Figma token so Claude Code can read the file.", "Tokens live in the Claude Code environment settings — never paste them into a chat."],
    where: ["Figma", "Claude Code"],
    how: [
      "In Figma, right-click the page in the left sidebar → Copy link to page. The link must contain node-id.",
      "Figma → Settings → Security → Personal access tokens → Generate new token, with the scopes below.",
      "In Claude Code (on the web), open the environment's settings → Environment variables and add FIGMA_TOKEN=<the token>. Never paste it into a chat.",
    ],
    doneWhen: "you have the page link and FIGMA_TOKEN is set in the environment.",
  },
  {
    id: "integrations",
    title: "Integrations → catalogue CSV",
    what: ["Turn the client's launch / integrations spreadsheet into the feature catalogue, so Snagboard finds them on the screens.", "Claude writes the CSV and leaves out keys, tokens, passwords and other secrets."],
    where: ["Claude", "Snagboard"],
    how: [
      "Start a Claude chat, attach the spreadsheet and paste the prompt below.",
      "Check the \"Columns I dropped\" list: nothing secret may be in the CSV.",
      "Save the CSV, then (team) Feature catalogue → Import from Excel/CSV → Preview → Import.",
    ],
    doneWhen: "the integrations are in the catalogue.",
  },
  {
    id: "package",
    title: "Make the design package",
    what: ["Claude Code turns the Figma page into a design package: every screen as an image with its fonts and colours.", "It publishes the package to Snagboard and gives you an Import it link."],
    where: ["Claude Code"],
    how: ["Paste the Figma page link into the field: the prompt updates.", "Copy the prompt into Claude Code on the Snagboard repo and answer its one question.", "Open the Import it link it prints at the end."],
    doneWhen: "the packager printed the Import it link.",
  },
  {
    id: "import",
    title: "Import",
    what: ["Snagboard makes a project from the package: categories, screens and the platforms you check.", "Then it finds the catalogue's features on the screens."],
    where: ["Snagboard"],
    how: [
      "Phone / full pairs: choose Full length only (recommended) or Both.",
      "Pick the platforms (iOS, Android or both).",
      "Features step: map, create or ignore the names it couldn't place — or skip it.",
    ],
    doneWhen: "the project opens on its first screen.",
  },
  {
    id: "snag",
    title: "Snag",
    what: ["Compare each design with a screenshot of the build and pin every difference as an issue.", "Marking each screen reviewed on every platform unlocks the dashboard."],
    where: ["Snagboard"],
    how: [
      "Add a build screenshot per platform: drop it, choose it, or paste it (Ctrl/⌘ + V).",
      "Click the design or the screenshot for a pin, drag for a box; give it an element name, a description and a severity.",
      "Click Mark reviewed & next to move on. ? shows every tool and key.",
    ],
    doneWhen: "every screen is reviewed on every platform (the dashboard unlocks).",
  },
  {
    id: "claude",
    title: "Set up Claude",
    what: ["A Claude Project with a baseline (issue cards) in its Knowledge and the live hub for current numbers.", "Claude can then answer questions about the project and propose changes for you to review."],
    where: ["Snagboard", "Claude"],
    how: ["Open the project's Set up Claude project wizard below and follow its 5 steps.", "The team turns on the live hub; anyone with the link can do the other steps."],
    doneWhen: "the dashboard shows \"Claude set up ✓\".",
  },
  {
    id: "rounds",
    title: "Every round",
    what: ["Each new build is a round: re-check the open issues and snag what's new.", "Claude reads the hub, so it always sees the current state."],
    where: ["Snagboard", "Claude"],
    how: [
      "Dashboard → Start new round when a new build is ready, then Re-check.",
      "Ask the Claude Project what changed (question below) and paste its changes back with Paste from Claude.",
      "When the journey card says \"N new issues since baseline — refresh?\", download a new baseline and replace the old files.",
    ],
    doneWhen: "the journey reaches Ready for sign-off.",
  },
];

export const GUIDE_STORAGE_KEY = "snag:guide";

export function isGuideStep(v: unknown): v is GuideStepId {
  return typeof v === "string" && (GUIDE_STEP_IDS as readonly string[]).includes(v);
}

export function stepIndex(id: GuideStepId): number {
  return GUIDE_STEP_IDS.indexOf(id);
}

/** The step before / after, or null at the ends. */
export function neighbour(id: GuideStepId, dir: -1 | 1): GuideStepId | null {
  return GUIDE_STEP_IDS[stepIndex(id) + dir] ?? null;
}

/** Stored done marks → a clean list (unknown ids dropped, each once). */
export function parseDone(raw: string | null): GuideStepId[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? GUIDE_STEP_IDS.filter((id) => v.includes(id)) : [];
  } catch {
    return [];
  }
}

export function toggleDone(done: readonly GuideStepId[], id: GuideStepId): GuideStepId[] {
  return done.includes(id) ? done.filter((d) => d !== id) : GUIDE_STEP_IDS.filter((s) => s === id || done.includes(s));
}

/** The step to open: the deep link, else the first not done, else the first. */
export function initialStep(param: string | null | undefined, done: readonly GuideStepId[]): GuideStepId {
  if (isGuideStep(param)) return param;
  return GUIDE_STEP_IDS.find((s) => !done.includes(s)) ?? "prepare";
}

/** A Snagboard project link or bare slug → the slug (12 chars), else null. */
export function slugFromLink(value: string, isSlug: (s: string) => boolean): string | null {
  const v = value.trim();
  if (isSlug(v)) return v;
  const m = /\/p\/([^/?#\s]+)/.exec(v);
  return m && isSlug(m[1]!) ? m[1]! : null;
}

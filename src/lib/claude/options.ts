import { z } from "zod";

/** Export for Claude options (SPEC §9.2): mode, since, cards, screens. The scope uses the export filters (SPEC §9). */

export const CLAUDE_MODES = ["full", "compact", "since_last", "since"] as const;
export type ClaudeMode = (typeof CLAUDE_MODES)[number];

export const CLAUDE_MODE_LABEL: Record<ClaudeMode, string> = {
  full: "Full",
  compact: "Compact",
  since_last: "Changes since last Claude export",
  since: "Changes since…",
};

export type ClaudeSince = { kind: "date"; at: string } | { kind: "round"; round: number };

export interface ClaudeOptions {
  mode: ClaudeMode;
  /** Only for mode `since`. */
  since: ClaudeSince | null;
  /** Include issue cards (`images/issues/SNAG-n.png`). */
  cards: boolean;
  /** Include full screens (`images/screens/…`); never in Compact. */
  screens: boolean;
}

const flag = z.enum(["0", "1", "true", "false"]).transform((v) => v === "1" || v === "true");

const optionsSchema = z.object({
  mode: z.enum(CLAUDE_MODES).default("full"),
  since: z
    .string()
    .max(40)
    .refine((v) => !Number.isNaN(Date.parse(v)), "since: a date like 2026-12-01 or 2026-12-01T09:00Z")
    .optional(),
  sinceRound: z.coerce.number().int().min(1).max(10_000).optional(),
  cards: flag.default(true),
  screens: flag.default(false),
});

/** Parses the option params; throws a readable message (the route turns it into a 400). */
export function parseClaudeOptions(params: URLSearchParams): ClaudeOptions {
  const raw = Object.fromEntries([...params].filter(([k]) => ["mode", "since", "sinceRound", "cards", "screens"].includes(k)));
  const parsed = optionsSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(`${first?.path.join(".") || "options"}: ${first?.message ?? "invalid"}`);
  }
  const o = parsed.data;
  let since: ClaudeSince | null = null;
  if (o.mode === "since") {
    if (o.sinceRound !== undefined) since = { kind: "round", round: o.sinceRound };
    else if (o.since !== undefined) since = { kind: "date", at: new Date(o.since).toISOString() };
    else throw new Error("since: say since when (a date, or sinceRound=N).");
  }
  return { mode: o.mode, since, cards: o.cards, screens: o.mode === "compact" ? false : o.screens };
}

/** The option params for a query string (filters are added separately). */
export function claudeOptionsParams(o: ClaudeOptions): URLSearchParams {
  const p = new URLSearchParams({ mode: o.mode });
  if (o.mode === "since" && o.since) {
    if (o.since.kind === "round") p.set("sinceRound", String(o.since.round));
    else p.set("since", o.since.at);
  }
  if (!o.cards) p.set("cards", "0");
  if (o.screens && o.mode !== "compact") p.set("screens", "1");
  return p;
}

// ---------- presets (SPEC §9.2) ----------

export const CLAUDE_PRESETS = ["triage", "round", "archive"] as const;
export type ClaudePreset = (typeof CLAUDE_PRESETS)[number];

export const CLAUDE_PRESET_LABEL: Record<ClaudePreset, string> = {
  triage: "Triage (compact)",
  round: "Round report",
  archive: "Full archive",
};

export const CLAUDE_PRESET_HINT: Record<ClaudePreset, string> = {
  triage: "Open issues, short text, cards for P1/P2. Cheapest — good for finding duplicates and vague issues.",
  round: "Everything that changed since this round started, with a card per issue.",
  archive: "Every issue with cards and full screens. Large — for a one-off deep review.",
};

/** What a preset sets: the status scope and the options. */
export function presetSettings(preset: ClaudePreset, currentRound: number): { status: "open" | "all"; options: ClaudeOptions } {
  switch (preset) {
    case "triage":
      return { status: "open", options: { mode: "compact", since: null, cards: true, screens: false } };
    case "round":
      return { status: "all", options: { mode: "since", since: { kind: "round", round: currentRound }, cards: true, screens: false } };
    case "archive":
      return { status: "all", options: { mode: "full", since: null, cards: true, screens: true } };
  }
}

/** Whether an issue of this severity gets a card (Compact: P1/P2 only). */
export function wantsCard(o: Pick<ClaudeOptions, "mode" | "cards">, severity: "P1" | "P2" | "P3"): boolean {
  if (!o.cards) return false;
  return o.mode !== "compact" || severity !== "P3";
}

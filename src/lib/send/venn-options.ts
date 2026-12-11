import type { IssueStatus, Platform } from "@shared/constants";
import { compareStoresSchema, parseVennPlatform, splitStoreList, storeKeySchema, type VennPlatformChoice } from "@shared/venn";

/**
 * B19: Fix with Venn proposal options (SPEC §9.1) as query parameters of `GET /api/p/<slug>/send` and `…/venn.zip`.
 * The dialog builds them; the server parses them. Pure.
 */
export interface VennOptions {
  /** Store key typed in the dialog; null = the project's Venn store. */
  store: string | null;
  platform: VennPlatformChoice;
  figmaLink: boolean;
  issueLink: boolean;
  /** Stores to compare with ([] = off). */
  compare: string[];
  submit: boolean;
}

export const DEFAULT_VENN_OPTIONS: VennOptions = { store: null, platform: "auto", figmaLink: false, issueLink: false, compare: [], submit: false };

/** `&vennPlatform=…&figma=1&issueLink=1&compare=a,b&submit=1&store=…` (defaults left out). */
export function vennSearch(o: Partial<VennOptions>): string {
  const q = new URLSearchParams();
  if (o.platform && o.platform !== "auto") q.set("vennPlatform", o.platform);
  if (o.figmaLink) q.set("figma", "1");
  if (o.issueLink) q.set("issueLink", "1");
  if (o.compare && o.compare.length > 0) q.set("compare", o.compare.join(","));
  if (o.submit) q.set("submit", "1");
  if (o.store) q.set("store", o.store);
  const s = q.toString();
  return s ? `&${s}` : "";
}

/**
 * Reads the options; `platform` is read from `vennPlatform` because `platform` is also the export filter. Invalid store
 * keys throw (zod), so the route answers 400.
 */
export function parseVennOptions(search: URLSearchParams): VennOptions {
  const store = search.get("store");
  const compare = search.get("compare");
  return {
    store: store && store.trim() ? storeKeySchema.parse(store) : null,
    platform: parseVennPlatform(search.get("vennPlatform")),
    figmaLink: search.get("figma") === "1",
    issueLink: search.get("issueLink") === "1",
    compare: compare ? compareStoresSchema.parse(splitStoreList(compare)) : [],
    submit: search.get("submit") === "1",
  };
}

/** B19: what `GET /send` returns besides the text for Fix with Venn proposal (the dialog's store and platform controls). */
export interface VennMeta {
  projectId: string;
  version: number;
  /** The project's Venn store key (null = not set). */
  store: string | null;
  compareStores: string[];
  /** The project's platforms (UI order). */
  platforms: Platform[];
  /** The browser is unlocked: may save the store to the project. */
  team: boolean;
  issues: { number: number; platforms: { platform: Platform; status: IssueStatus }[] }[];
}

/** Remembered per browser (SPEC §9.1): every option but Platform and the store. */
export interface VennPrefs {
  figmaLink: boolean;
  issueLink: boolean;
  compareOn: boolean;
  submit: boolean;
}
/** Remembered per browser and project: a typed store key and the picked comparison stores. */
export interface VennProjectPrefs {
  store: string | null;
  compare: string[] | null;
}

export const VENN_PREFS_KEY = "snag:venn";
export const vennProjectPrefsKey = (slug: string) => `snag:venn:${slug}`;
export const DEFAULT_VENN_PREFS: VennPrefs = { figmaLink: false, issueLink: false, compareOn: false, submit: false };

const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);

export function readVennPrefs(raw: string | null): VennPrefs {
  try {
    const o = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    return {
      figmaLink: bool(o.figmaLink, false),
      issueLink: bool(o.issueLink, false),
      compareOn: bool(o.compareOn, false),
      submit: bool(o.submit, false),
    };
  } catch {
    return DEFAULT_VENN_PREFS;
  }
}

export function readVennProjectPrefs(raw: string | null): VennProjectPrefs {
  try {
    const o = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const store = typeof o.store === "string" && storeKeySchema.safeParse(o.store).success ? o.store : null;
    const compare = Array.isArray(o.compare) ? o.compare.filter((s): s is string => typeof s === "string") : null;
    return { store, compare };
  } catch {
    return { store: null, compare: null };
  }
}

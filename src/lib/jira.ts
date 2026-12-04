import { z } from "zod";

/** Link to a Jira issue when `NEXT_PUBLIC_JIRA_BASE_URL` is set (SPEC §9), else null. */
export function jiraUrl(key: string): string | null {
  const base = process.env.NEXT_PUBLIC_JIRA_BASE_URL?.trim().replace(/\/+$/, "");
  return base ? `${base}/browse/${encodeURIComponent(key)}` : null;
}

/** Jira issue key: project key (letters, digits, `_`; starts with a letter) + `-` + number. Stored upper case. */
export const JIRA_KEY_PATTERN = /^[A-Z][A-Z0-9_]+-\d{1,9}$/;

export const jiraKeySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(JIRA_KEY_PATTERN, "Jira key: use the form ABC-123");

export interface JiraKeyLine {
  /** Issue number (`#12` → 12). */
  number: number;
  /** Normalised key, or null to clear it. */
  key: string | null;
}

export interface ParsedJiraKeys {
  entries: JiraKeyLine[];
  /** Lines that could not be read, with a reason. */
  errors: { line: string; message: string }[];
}

const NUMBER_REF = /^(?:#|SNAG-)?(\d{1,9})$/i;
const LINE = /^\s*(?:#|SNAG-)?(\d{1,9})\s*(?:[:=,>\-–—→]|\s)\s*([A-Za-z][A-Za-z0-9_]*-\d{1,9})\s*$/i;

/**
 * Paste format of the "Paste Jira keys" dialog (SPEC §9): lines like `#12 ABC-123` (also `12: ABC-123`,
 * `SNAG-12,ABC-123`) or JSON `{"12":"ABC-123"}`. Later lines win over earlier ones for the same number.
 */
export function parseJiraKeys(text: string): ParsedJiraKeys {
  const trimmed = text.trim();
  const byNumber = new Map<number, JiraKeyLine>();
  const errors: ParsedJiraKeys["errors"] = [];
  const add = (line: string, num: number, key: string | null) => {
    if (key !== null && !JIRA_KEY_PATTERN.test(key)) {
      errors.push({ line, message: `"${key}" isn't a Jira key (use the form ABC-123).` });
      return;
    }
    byNumber.set(num, { number: num, key });
  };

  if (trimmed.startsWith("{")) {
    let json: unknown;
    try {
      json = JSON.parse(trimmed);
    } catch {
      return { entries: [], errors: [{ line: trimmed.slice(0, 60), message: "That isn't valid JSON." }] };
    }
    if (typeof json !== "object" || json === null || Array.isArray(json)) return { entries: [], errors: [{ line: trimmed.slice(0, 60), message: "Expected an object like {\"12\":\"ABC-123\"}." }] };
    for (const [k, v] of Object.entries(json)) {
      const m = NUMBER_REF.exec(k.trim());
      const line = `${k}: ${String(v)}`;
      if (!m) errors.push({ line, message: "The issue number must look like 12 or #12." });
      else if (v === null || v === "") add(line, Number(m[1]), null);
      else if (typeof v !== "string") errors.push({ line, message: "The Jira key must be text, e.g. ABC-123." });
      else add(line, Number(m[1]), v.trim().toUpperCase());
    }
  } else {
    for (const raw of trimmed.split(/\r?\n/)) {
      const line = raw.trim();
      if (line === "" || line.startsWith("//")) continue;
      const m = LINE.exec(line);
      if (!m) errors.push({ line, message: "Use the form #12 ABC-123." });
      else add(line, Number(m[1]), m[2]!.toUpperCase());
    }
  }
  return { entries: [...byNumber.values()].sort((a, b) => a.number - b.number), errors };
}

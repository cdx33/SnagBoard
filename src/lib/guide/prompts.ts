/**
 * Getting started guide (SPEC §8.6): the prompts its copy buttons give. Pure.
 * `USE04_PROMPT` must equal the block between the markers in prompts/USE-04-integrations-catalogue.md (a test checks).
 */

export const USE04_PROMPT = `The attached spreadsheet lists the integrations, modules and features of a mobile app launch. Turn it into a CSV for the Snagboard feature catalogue.

Output exactly one CSV in a \`\`\`csv code block, comma-separated, UTF-8, with a header row and these columns in this order:
Name, Kind, Vendor, Match keywords, States to check, Notes

Rules:
- One row per integration, module, feature or flow that will be visible in the app's screens.
- Name: the short name the team uses (e.g. "Recharge", "Gift with purchase"). Unique.
- Kind: one of integration, feature, module, flow (integration = a third-party service).
- Vendor: the provider's name for integrations, else empty.
- Match keywords: words a designer would use in Figma layer or component names for it, separated by ";" (e.g. "recharge; subscription; subscribe and save"). Lower case, no punctuation.
- States to check: the states a tester must see on screen, separated by ";" (e.g. "Not subscribed; Subscribed; Error").
- Notes: one short line of useful context, else empty.
- Quote any cell that contains a comma, quote or line break.
- NEVER include API keys, tokens, secrets, passwords, client IDs, account numbers, login details or any "your details" / credentials columns or values, even if they are in the spreadsheet. Leave them out completely.

After the CSV, write a short list headed "Columns I dropped" that names every column of the spreadsheet you did not use, and why (e.g. "API key — secret", "Owner email — not needed"). Then list any rows you were unsure about.`;

/** The line that starts prompts/USE-01-make-package.md in Claude Code. */
export function use01Prompt(figmaLink: string): string {
  const link = figmaLink.trim() || "<figma link to a page or section>";
  return `Run prompts/USE-01-make-package.md for: ${link}`;
}

export type FigmaLinkCheck = "empty" | "ok" | "no-node" | "not-figma";

/** A Figma link to a page or section: figma.com/design|file/… with a node-id. */
export function checkFigmaLink(value: string): FigmaLinkCheck {
  const v = value.trim();
  if (v === "") return "empty";
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    return "not-figma";
  }
  if (!/(^|\.)figma\.com$/.test(url.hostname) || !/^\/(design|file|proto)\//.test(url.pathname)) return "not-figma";
  return url.searchParams.get("node-id") ? "ok" : "no-node";
}

export const FIGMA_LINK_HINT: Record<Exclude<FigmaLinkCheck, "ok" | "empty">, string> = {
  "no-node": "This link has no node-id: Claude Code will list the pages and ask which one. Copy the link with the page or section selected to skip that.",
  "not-figma": "That doesn't look like a Figma design link (figma.com/design/…).",
};

/** Guide step 7: the round question for the Claude Project (Claude finds the round on the hub's index page). */
export const ROUND_QUESTION =
  "What changed since the current round started? List per platform the issues fixed, still open and new, and what blocks sign-off now.";

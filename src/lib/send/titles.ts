import type { SendTemplateId } from "./types";

/** Send template titles (front matter `title` in prompts/send/*.md) for places that only have the id (thread, timeline). */
export const SEND_TEMPLATE_TITLE: Readonly<Record<SendTemplateId, string>> = {
  "create-jira": "Create Jira tickets",
  "fix-in-cursor": "Fix in Cursor",
  "dev-handoff": "Developer handoff",
  duplicates: "Find duplicates",
  "standup-summary": "Stand-up summary",
  "client-summary": "Client summary",
  "feature-checklist": "Feature checklist update",
  "claude-project-update": "Project update",
  triage: "Triage with Claude",
};

export function templateTitle(id: string | null | undefined): string {
  return (id && (SEND_TEMPLATE_TITLE as Record<string, string>)[id]) || id || "a template";
}

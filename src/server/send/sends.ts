import "server-only";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { EventType } from "@shared/constants";
import { renderReport } from "@/lib/exports/report";
import { renderFeatures } from "@/lib/exports/features";
import { renderTasks, type TaskOptions } from "@/lib/exports/tasks";
import { buildExportJson } from "@/lib/exports/json";
import type { ExportDataset, ExportFilter } from "@/lib/exports/types";
import { renderLiveMarkdown } from "@/lib/claude/bundle";
import { sendText, splitSteps, type SendTemplate, type SendTemplateId } from "@/lib/send/types";
import { loadClaudeData } from "../claude/data";
import { getDb } from "../db";
import { events, issues, type Project } from "../db/schema";
import { loadExportData, loadFeaturesExport } from "../exports/data";

/** Send to… (SPEC §9.1): the text to copy, the only-new rule, and recording a send. */

/** Events that make an already-sent issue "changed since last send". A Jira key paste is not one. */
export const CHANGE_EVENTS: EventType[] = ["issue_edited", "issue_moved", "status_changed", "reply_added"];

/**
 * Numbers of issues already sent to `template` with no change since: skipped by "Only new or changed since last
 * send". One query, project-wide.
 */
export async function unchangedSince(projectId: string, template: SendTemplateId): Promise<Set<number>> {
  const rows = await getDb()
    .select({ number: issues.number })
    .from(issues)
    .where(
      and(
        eq(issues.projectId, projectId),
        isNull(issues.deletedAt),
        eq(issues.lastSentTo, template),
        sql`${issues.lastSentAt} is not null`,
        sql`not exists (select 1 from ${events} where ${events.issueId} = ${issues.id}
              and ${events.type} in (${sql.join(CHANGE_EVENTS.map((t) => sql`${t}`), sql`, `)})
              and ${events.createdAt} > ${issues.lastSentAt})`,
      ),
    );
  return new Set(rows.map((r) => r.number));
}

/** The data of an export-dataset template (`claude` data is built by `buildSend` from the live link instead). */
export function renderSendData(template: Pick<SendTemplate, "data">, d: ExportDataset, opts: TaskOptions = {}): string {
  switch (template.data) {
    case "claude":
    case "report":
      return renderReport(d);
    case "tasks":
      return renderTasks(d, opts);
    case "json":
      return `\`\`\`json\n${JSON.stringify(buildExportJson(d), null, 2)}\n\`\`\``;
    case "features":
      return renderFeatures(d);
  }
}

/**
 * B17 (SPEC §9.1): the Fix in Cursor text. One issue carries "Steps for you" inside its task; a batch states them once,
 * in the template above the data.
 */
export function tasksText(template: Pick<SendTemplate, "body">, data: ExportDataset, hubIssueUrl: ((n: number) => string) | null, opts: { groupByFeature?: boolean } = {}): string {
  const { intro, steps } = splitSteps(template.body);
  const single = data.issues.length === 1;
  const text = renderTasks(data, { steps: single ? steps : null, hubIssueUrl });
  return sendText(single ? { body: intro } : template, text, opts);
}

export interface SendPayload {
  text: string;
  numbers: number[];
}

/** The Copy text for a template + filter (+ only-new). */
export async function buildSend(
  project: Project,
  template: SendTemplate,
  filter: ExportFilter & { screen?: string },
  onlyNew: boolean,
  appUrl: string,
  opts: { groupByFeature?: boolean; hubIssueUrl?: ((n: number) => string) | null } = {},
): Promise<SendPayload> {
  // The feature checklist covers every project feature: no issue scope, nothing to record (SPEC §9.1).
  if (template.data === "features") return { text: sendText(template, renderFeatures(await loadFeaturesExport(project, appUrl))), numbers: [] };
  // B12: the live link's content (README + overview + compact issues + last 7 days), the same text Claude reads there.
  if (template.data === "claude") {
    const c = await loadClaudeData(project, filter, { mode: "compact", since: null, cards: true, screens: false }, { appUrl, live: true });
    return { text: sendText(template, renderLiveMarkdown(c)), numbers: c.data.issues.map((i) => i.number) };
  }
  const skip = onlyNew ? await unchangedSince(project.id, template.id) : null;
  const loaded = await loadExportData(project, filter, { appUrl, skip });
  // Handoffs leave duplicates out (SPEC §9.1): one ticket / task per real problem.
  const data = template.track ? { ...loaded, issues: loaded.issues.filter((i) => i.duplicateOf === null) } : loaded;
  const groupByFeature = template.groupByFeature && opts.groupByFeature === true;
  const numbers = data.issues.map((i) => i.number);
  if (template.data === "tasks") return { text: tasksText(template, data, opts.hubIssueUrl ?? null, { groupByFeature }), numbers };
  return { text: sendText(template, renderSendData(template, data), { groupByFeature }), numbers };
}

/**
 * Records a send of a handoff template: `lastSentAt`/`lastSentTo` on the live, non-suggested issues among `numbers`
 * and one `issues_sent` event. Raw update so `updated_at`/`version` stay as they are (a send is not an edit).
 */
export async function recordSend(project: Project, template: SendTemplate, numbers: readonly number[], by: string | null): Promise<{ recorded: number }> {
  if (!template.track) return { recorded: 0 };
  const db = getDb();
  const updated = await db.execute<{ number: number }>(sql`
    update ${issues} set last_sent_at = now(), last_sent_to = ${template.id}
    where ${issues.projectId} = ${project.id} and ${issues.deletedAt} is null and ${issues.status} <> 'suggested'
      and ${inArray(issues.number, [...numbers])}
    returning ${issues.number} as number`);
  const sent = updated.rows.map((r) => Number(r.number)).sort((a, b) => a - b);
  if (sent.length > 0) {
    await db.insert(events).values({ projectId: project.id, type: "issues_sent", by, data: { template: template.id, numbers: sent, count: sent.length } });
  }
  return { recorded: sent.length };
}

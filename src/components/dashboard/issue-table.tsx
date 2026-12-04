import Link from "next/link";
import type { ReactNode } from "react";
import { JIRA_CHIP } from "@/components/issues/issue-styles";
import { SeverityChip, StatusChip } from "@/components/issues/thread-popover";
import { firstLine } from "@/lib/issues/rules";
import { issueLink, type IssueDto } from "@/lib/issues/types";
import { jiraUrl } from "@/lib/jira";
import { plural } from "@/lib/format";

export interface IssueRowInfo {
  screenName: string;
  stateLabel: string | null;
  categoryName: string;
}

/** The dashboard's issue list (SPEC §8): rows link to the issue on its screen. */
export function IssueTable({ slug, issues, info, empty }: { slug: string; issues: IssueDto[]; info: (i: IssueDto) => IssueRowInfo | undefined; empty: ReactNode }) {
  if (issues.length === 0) {
    return <p className="text-muted-foreground rounded-lg border border-dashed bg-white p-6 text-center text-sm">{empty}</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground text-xs tabular-nums" aria-live="polite">
        {plural(issues.length, "issue")}
      </p>
      <ul aria-label="Issues" className="divide-y overflow-hidden rounded-xl border bg-white">
        {issues.map((i) => {
          const where = info(i);
          const jira = i.jiraKey ? jiraUrl(i.jiraKey) : null;
          return (
            <li key={i.id} className="flex items-center hover:bg-neutral-50">
              <Link href={issueLink(slug, i.screenKey, i.number)} className="flex min-w-0 flex-1 flex-col gap-1 px-3 py-2.5 outline-none focus-visible:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-inset">
                <span className="flex items-center gap-2 text-sm">
                  <span className="font-semibold tabular-nums">#{i.number}</span>
                  <SeverityChip severity={i.severity} />
                  <span className="min-w-0 truncate font-medium" title={i.elementName}>
                    {i.elementName}
                  </span>
                  <span className="text-muted-foreground min-w-0 flex-1 truncate" title={firstLine(i.body, 300)}>
                    — {firstLine(i.body, 120)}
                  </span>
                </span>
                <span className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs">
                  {where ? (
                    <span>
                      {where.screenName}
                      {where.stateLabel ? ` · ${where.stateLabel}` : ""} · {where.categoryName}
                    </span>
                  ) : null}
                  <span>· Round {i.roundCreated}</span>
                  <span>· {i.authorName}</span>
                  {i.source === "claude" ? <span>· from Claude</span> : null}
                </span>
              </Link>
              <div className="flex shrink-0 items-center gap-2 px-3">
                {i.jiraKey ? (
                  jira ? (
                    <a href={jira} target="_blank" rel="noreferrer" className={`${JIRA_CHIP} hover:underline`}>
                      {i.jiraKey}
                    </a>
                  ) : (
                    <span className={JIRA_CHIP}>{i.jiraKey}</span>
                  )
                ) : null}
                <StatusChip status={i.status} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

import { BulkSuggestionButtons } from "@/components/dashboard/bulk-suggestions";
import { IssueTable, type IssueRowInfo } from "@/components/dashboard/issue-table";
import type { Platform } from "@shared/constants";
import type { IssueDto } from "@/lib/issues/types";
import { plural } from "@/lib/format";

/**
 * The "Suggested" list (SPEC §8/§9): suggestions grouped by screen, each group with
 * "Accept all" / "Reject all" for the team. Everyone can open an issue and accept or reject it there.
 */
export function SuggestedGroups({
  slug,
  issues,
  info,
  isTeam,
  platforms,
  screenOrder,
}: {
  slug: string;
  issues: IssueDto[];
  /** Screen details by screen key. */
  info: Record<string, IssueRowInfo>;
  isTeam: boolean;
  platforms: readonly Platform[];
  /** Screen keys in project order. */
  screenOrder: string[];
}) {
  const byScreen = new Map<string, IssueDto[]>();
  for (const i of issues) byScreen.set(i.screenKey, [...(byScreen.get(i.screenKey) ?? []), i]);
  const groups = [...byScreen].sort((a, b) => screenOrder.indexOf(a[0]) - screenOrder.indexOf(b[0]));
  return (
    <div className="flex flex-col gap-4" data-testid="suggested-groups">
      {groups.map(([key, list]) => {
        const where = info[key];
        return (
          <section key={key} aria-label={where?.screenName ?? key} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-medium">
                {where?.screenName ?? key}
                {where?.stateLabel ? <span className="text-muted-foreground font-normal"> · {where.stateLabel}</span> : null}
              </h3>
              <span className="text-muted-foreground text-xs">{plural(list.length, "suggestion")}</span>
              {isTeam ? (
                <span className="ml-auto">
                  <BulkSuggestionButtons slug={slug} screenKey={key} count={list.length} />
                </span>
              ) : null}
            </div>
            <IssueTable slug={slug} issues={list} info={info} empty="" platforms={platforms} />
          </section>
        );
      })}
    </div>
  );
}

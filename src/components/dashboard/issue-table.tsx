"use client";

import { CheckIcon, SendIcon, WrenchIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import { JIRA_CHIP, PROPOSAL_CHIP } from "@/components/issues/issue-styles";
import { SeverityChip, StatusChip } from "@/components/issues/thread-popover";
import { TypeChip } from "@/components/issues/issue-type";
import { IssueProgressChips } from "@/components/issues/progress-chips";
import { FixWithVennDialog } from "@/components/venn/fix-with-venn-dialog";
import { SendDialog } from "@/components/send/send-dialog";
import { postJson } from "@/lib/api-client";
import { needsSeverityConfirm } from "@/lib/issues/progress-chips";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { groupDuplicates } from "@/lib/issues/duplicates";
import { isOnPlatform } from "@/lib/issues/platforms";
import { cn } from "@/lib/utils";
import { firstLine } from "@/lib/issues/rules";
import { issueLink, type IssueDto } from "@/lib/issues/types";
import { jiraUrl } from "@/lib/jira";
import { plural } from "@/lib/format";
import { useHoverPreview } from "@/components/images/hover-preview";
import { buildImage, designImage, type ScreenImages } from "@/components/images/items";
import { Lightbox, useLightbox } from "@/components/images/lightbox";
import { ThumbButton } from "@/components/images/thumb-button";
import { ThumbSizeControl } from "@/components/images/thumb-size-control";
import { compareModes, type LightboxItem } from "@/components/images/types";
import { useThumbSize } from "@/components/images/use-thumb-size";

export interface IssueRowInfo {
  screenName: string;
  stateLabel: string | null;
  categoryName: string;
  /** Thumbnail and full images (row thumb, Lightbox, SPEC §11.1). */
  images?: ScreenImages & { thumbUrl: string; thumbW: number; thumbH: number; frameW: number; frameH: number };
}

/** Lightbox item of an issue: its card (design and build crops with the marker), or the two screens side by side. */
function issueItem(slug: string, i: IssueDto, info: IssueRowInfo | undefined, platform: Platform | null): LightboxItem {
  const p = platform ?? i.platforms[0]?.platform ?? null;
  const card = {
    src: `/api/p/${slug}/issues/${i.number}/card.png${p ? `?platform=${p}` : ""}`,
    width: 0,
    height: 0,
    whole: true,
    label: "Card",
    alt: `Card of issue #${i.number}: ${i.elementName}`,
  };
  const im = info?.images;
  const screens = im ? compareModes(designImage(im), buildImage(im, p))[0]! : null;
  return {
    id: String(i.number),
    title: `#${i.number} · ${i.elementName}`,
    subtitle: info ? `${info.screenName}${info.stateLabel ? ` · ${info.stateLabel}` : ""} — ${firstLine(i.body, 120)}` : firstLine(i.body, 120),
    href: issueLink(slug, i.screenKey, i.number, p ?? undefined),
    hrefLabel: "Open issue",
    modes: [{ label: "Card", panes: [card] }, ...(screens ? [{ label: "Screens", panes: screens.panes }] : [])],
  };
}

/**
 * The dashboard's issue list (SPEC §8): rows link to the issue on its screen and show platform statuses and the
 * assignee. With `selectable`, rows have checkboxes and the selection can be sent with Send to… (SPEC §9.1).
 */
export function IssueTable({
  slug,
  issues,
  info,
  empty,
  platforms,
  platform = null,
  selectable = false,
  readOnly = false,
}: {
  slug: string;
  issues: IssueDto[];
  /** Screen details by screen key. */
  info: Record<string, IssueRowInfo>;
  empty: ReactNode;
  /** Enabled platforms; chips per platform show with two. */
  platforms: readonly Platform[];
  /** The dashboard's platform filter: rows open on that platform. */
  platform?: Platform | null;
  selectable?: boolean;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [vennOpen, setVennOpen] = useState(false);
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  const thumbs = useThumbSize("dashboard");
  const preview = useHoverPreview();
  const lightbox = useLightbox();
  const visible = useMemo(() => new Set(issues.map((i) => i.number)), [issues]);
  // Only issues still in the list count (filters may have changed since they were ticked).
  const selected = useMemo(() => [...picked].filter((n) => visible.has(n)).sort((a, b) => a - b), [picked, visible]);
  const sendable = issues.filter((i) => i.status !== "suggested");
  const allPicked = sendable.length > 0 && sendable.every((i) => picked.has(i.number));
  const toConfirm = issues.filter((i) => selected.includes(i.number) && needsSeverityConfirm(i)).map((i) => i.number);

  /** Bulk "Confirm severity" (SPEC §8 item 5): a person agrees with the severities Claude set. */
  const confirmSeverity = async () => {
    setConfirming(true);
    try {
      const { confirmed } = await postJson<{ confirmed: number[] }>(`/api/p/${slug}/issues/confirm-severity`, { numbers: toConfirm });
      toast.success(`Severity confirmed on ${plural(confirmed.length, "issue")}`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't confirm. Try again.");
    } finally {
      setConfirming(false);
    }
  };

  if (issues.length === 0) {
    return (
      <div data-testid="empty-state" className="text-muted-foreground rounded-lg border border-dashed bg-white p-6 text-center text-sm">
        {empty}
      </div>
    );
  }
  const toggle = (n: number, on: boolean) =>
    setPicked((s) => {
      const next = new Set(s);
      if (on) next.add(n);
      else next.delete(n);
      return next;
    });
  const split = platforms.length > 1;

  const row = (i: IssueDto, nested: boolean) => {
    const where = info[i.screenKey];
    const jira = i.jiraKey ? jiraUrl(i.jiraKey) : null;
    const linkTo = platform && isOnPlatform(i, platform) ? platform : split ? (i.platforms[0]?.platform ?? null) : null;
    return (
      <li key={i.id} className={cn("flex items-center hover:bg-neutral-50", nested && "border-l-4 border-l-neutral-200 bg-neutral-50/40 pl-4")}>
        {selectable ? (
          <span className="pl-3">
            <Checkbox
              aria-label={`Select #${i.number}`}
              disabled={i.status === "suggested"}
              checked={picked.has(i.number)}
              onCheckedChange={(v) => toggle(i.number, v === true)}
            />
          </span>
        ) : null}
        {where?.images ? (
          <span className="py-2 pl-3">
            <ThumbButton
              src={where.images.thumbUrl}
              name={`#${i.number} on ${where.screenName}`}
              thumbW={where.images.thumbW}
              thumbH={where.images.thumbH}
              height={thumbs.px}
              pin={i.target === "design" ? { x: i.x, y: i.y, w: i.w, h: i.h, frameW: where.images.frameW, frameH: where.images.frameH } : null}
              onClick={() => lightbox.open(issues.findIndex((x) => x.number === i.number))}
              data-testid="issue-thumb"
              {...preview.bind({ src: where.images.imageUrl, width: where.images.imageW, height: where.images.imageH, alt: where.screenName })}
            />
          </span>
        ) : null}
        <Link
          href={issueLink(slug, i.screenKey, i.number, linkTo ?? undefined)}
          className="flex min-w-0 flex-1 flex-col gap-1 px-3 py-2.5 outline-none focus-visible:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-inset"
        >
          <span className="flex items-center gap-2 text-sm">
            <span className="font-semibold tabular-nums">#{i.number}</span>
            <SeverityChip severity={i.severity} />
            {i.type ? <TypeChip type={i.type} /> : null}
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
            {i.assignee ? <span data-testid="row-assignee">· Assigned to {i.assignee}</span> : null}
            {i.source === "claude" ? <span>· from Claude</span> : null}
            {i.duplicateOf !== null ? <span className="font-medium text-neutral-700">· Duplicate of #{i.duplicateOf}</span> : null}
            <IssueProgressChips issue={i} split={split} />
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
          {i.proposalUrl ? (
            <a href={i.proposalUrl} target="_blank" rel="noreferrer" className={`${PROPOSAL_CHIP} hover:underline`} title={i.proposalUrl} data-testid="row-proposal">
              Proposal
            </a>
          ) : null}
          {split && i.status !== "suggested" ? (
            <span className="flex flex-col items-end gap-0.5" data-testid="row-platforms">
              {i.platforms.map((p) => (
                <span key={p.platform} className="flex items-center gap-1 text-[11px]">
                  <span className="text-muted-foreground">{PLATFORM_LABEL[p.platform]}</span>
                  <StatusChip status={p.status} />
                </span>
              ))}
            </span>
          ) : (
            <StatusChip status={i.status} />
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-8 flex-wrap items-center gap-3">
        {selectable ? (
          <label className="flex items-center gap-2 text-xs">
            <Checkbox
              aria-label="Select all issues"
              checked={allPicked ? true : selected.length > 0 ? "indeterminate" : false}
              onCheckedChange={(v) => setPicked(v === true ? new Set(sendable.map((i) => i.number)) : new Set())}
            />
          </label>
        ) : null}
        <p className="text-muted-foreground text-xs tabular-nums" aria-live="polite">
          {plural(issues.length, "issue")}
          {selected.length > 0 ? ` · ${selected.length} selected` : ""}
        </p>
        {selected.length === 0 ? <ThumbSizeControl size={thumbs.size} onChange={thumbs.setSize} className="ml-auto" /> : null}
        {selectable && selected.length > 0 ? (
          <div className="ml-auto flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setPicked(new Set())}>
              Clear
            </Button>
            {toConfirm.length > 0 && !readOnly ? (
              <Button variant="outline" size="sm" disabled={confirming} onClick={() => void confirmSeverity()} data-testid="confirm-severity-selection">
                <CheckIcon /> Confirm severity ({toConfirm.length})
              </Button>
            ) : null}
            <Button variant="outline" size="sm" onClick={() => setVennOpen(true)} data-testid="venn-selection">
              <WrenchIcon /> Fix with Venn proposal ({selected.length})
            </Button>
            <Button size="sm" onClick={() => setSendOpen(true)} data-testid="send-selection">
              <SendIcon /> Send to… ({selected.length})
            </Button>
          </div>
        ) : null}
      </div>
      <ul aria-label="Issues" className="divide-y overflow-hidden rounded-xl border bg-white">
        {groupDuplicates(issues).flatMap((g) => {
          const open = expanded.has(g.issue.number);
          const out = [row(g.issue, false)];
          if (g.duplicates.length > 0) {
            out.push(
              <li key={`dupes-${g.issue.id}`} className="border-l-4 border-l-neutral-200 bg-neutral-50/40">
                <button
                  type="button"
                  aria-expanded={open}
                  className="text-muted-foreground w-full px-4 py-1.5 text-left text-xs hover:underline"
                  onClick={() =>
                    setExpanded((prev) => {
                      const next = new Set(prev);
                      if (open) next.delete(g.issue.number);
                      else next.add(g.issue.number);
                      return next;
                    })
                  }
                >
                  {open ? "Hide" : "+"} {plural(g.duplicates.length, "duplicate")} of #{g.issue.number} (not counted)
                </button>
              </li>,
            );
            if (open) out.push(...g.duplicates.map((d) => row(d, true)));
          }
          return out;
        })}
      </ul>
      {preview.element}
      {lightbox.props.open ? <Lightbox {...lightbox.props} items={issues.map((i) => issueItem(slug, i, info[i.screenKey], platform))} /> : null}
      {selectable ? (
        <SendDialog slug={slug} scope={{ kind: "selection", numbers: selected }} open={sendOpen} onOpenChange={setSendOpen} readOnly={readOnly} />
      ) : null}
      {selectable && vennOpen ? (
        <FixWithVennDialog
          slug={slug}
          scope={{ kind: "selection", numbers: selected }}
          title={plural(selected.length, "selected issue")}
          open
          onOpenChange={setVennOpen}
          readOnly={readOnly}
        />
      ) : null}
    </div>
  );
}

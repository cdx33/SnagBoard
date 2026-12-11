"use client";

import { CheckIcon, ChevronDownIcon, ChevronLeftIcon, CircleIcon, ChevronRightIcon, CopyPlusIcon, WrenchIcon, ExternalLinkIcon, HelpCircleIcon, LayoutDashboardIcon, LayoutGridIcon, LightbulbIcon, LinkIcon, ListChecksIcon, MapIcon, MoreHorizontalIcon, PackageIcon, SparklesIcon, RotateCcwIcon, SkipBackIcon, Trash2Icon, XIcon } from "lucide-react";
import { cn } from "cn";
import Link from "next/link";
import type { ReactNode } from "react";
import { LinkPending } from "@/components/app/link-pending";
import { NameChip } from "@/components/app/name-chip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Hint } from "@/components/app/hint";
import { APP_NAME } from "@/lib/app-name";
import { copyText } from "@/lib/clipboard";
import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import type { ReviewOrder } from "@/lib/step/review-flow";
import { figmaFrameUrl, type StepProject, type StepScreen } from "@/lib/step/types";

/**
 * One review pill per platform (SPEC §6.1): filled green with ✓ = reviewed, outlined with ○ = not yet. Click toggles
 * that platform; R toggles the shown one.
 */
function ReviewPill({
  label,
  name,
  reviewed,
  shown,
  multi,
  readOnly,
  onClick,
}: {
  label: string;
  /** Accessible name ("Reviewed on iOS" / "Reviewed"). */
  name: string;
  reviewed: boolean;
  shown: boolean;
  multi: boolean;
  readOnly: boolean;
  onClick: () => void;
}) {
  const where = multi ? ` on ${label}` : "";
  const tip = readOnly
    ? reviewed
      ? `Reviewed${where}`
      : `Not reviewed${where} yet`
    : `${reviewed ? `Reviewed${where} — click to undo` : `Not reviewed${where} yet — click to mark it`}${shown ? "" : ` (you are looking at the other platform)`}`;
  return (
    <Hint label={tip} keys={shown && !readOnly ? "R" : undefined}>
      <Button
        variant="outline"
        size="sm"
        aria-label={name}
        aria-pressed={reviewed}
        aria-disabled={readOnly || undefined}
        data-testid={multi ? `review-pill-${label.toLowerCase()}` : "review-pill"}
        data-shown={shown || undefined}
        onClick={readOnly ? undefined : onClick}
        className={cn(
          "gap-1.5 rounded-full px-3",
          reviewed
            ? "border-green-700 bg-green-600 text-white hover:bg-green-700 hover:text-white"
            : "border-neutral-400 border-dashed bg-white text-neutral-800 hover:bg-neutral-50",
          multi && shown && "font-semibold",
          readOnly && "cursor-default",
        )}
      >
        {reviewed ? <CheckIcon aria-hidden className="size-3.5 stroke-[3]" /> : <CircleIcon aria-hidden className="size-3.5" />}
        <span>{multi ? label : "Reviewed"}</span>
        <span className={cn("text-xs font-normal", reviewed ? "text-green-50" : "text-neutral-500", multi ? "hidden min-[1400px]:inline" : "sr-only")}>
          {reviewed ? "reviewed" : "to review"}
        </span>
      </Button>
    </Hint>
  );
}

function copyLink() {
  void copyText(window.location.href, "Link copied", "Couldn't copy. Copy the address from the browser bar instead.");
}

/** Step top bar (SPEC §6.1). */
export function StepTopBar({
  project,
  categoryName,
  screen,
  index,
  total,
  onPrev,
  onNext,
  onFirst,
  onToggleReviewedFor,
  onMap,
  onHelp,
  onShowTips,
  reviewOrder,
  onReviewOrder,
  onPasteFromClaude,
  onExportClaude,
  onSetupClaude,
  onDeleteScreen,
  onMarkDuplicate,
  onFixWithVenn,
  readOnly,
  recheck,
  platform,
  journey,
  screenStatus,
  onGuide,
}: {
  /** Compact journey chip (SPEC §6.1), after the project name. */
  journey?: ReactNode;
  /** Screen status chip for the shown platform, after the screen name. */
  screenStatus?: ReactNode;
  /** ⋯ → How Snagboard works. */
  onGuide?: () => void;
  /** The platform shown: Reviewed and R act on it (SPEC §6.1). */
  platform: Platform;
  project: StepProject;
  categoryName: string;
  screen: StepScreen;
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  onFirst: () => void;
  /** Toggles Reviewed for one platform (pill click). */
  onToggleReviewedFor: (p: Platform) => void;
  onMap: () => void;
  /** Opens the Tools & shortcuts popover. */
  onHelp: () => void;
  /** Starts the first-visit tips again. */
  onShowTips?: () => void;
  reviewOrder: ReviewOrder;
  onReviewOrder: (order: ReviewOrder) => void;
  onPasteFromClaude: () => void;
  onExportClaude: () => void;
  /** ⋯ → Set up Claude project (SPEC §8.7). */
  onSetupClaude?: () => void;
  /** Team only (SPEC §2); absent for everyone else and when read-only. */
  onDeleteScreen?: () => void;
  /** B17 (SPEC §6.3): any link holder; absent when read-only or the screen is hidden. */
  onMarkDuplicate?: () => void;
  /** B17: Fix with Venn proposal — this screen's open issues. */
  onFixWithVenn: () => void;
  readOnly: boolean;
  /** Re-check mode (SPEC §8): progress, own navigation limits, exit. Replaces the Reviewed button. */
  recheck?: { done: number | null; total: number | null; canPrev: boolean; canNext: boolean; onExit: () => void };
}) {
  const multi = project.platforms.length > 1;
  return (
    <header className="z-30 flex h-12 shrink-0 items-center gap-2 border-b bg-white px-3">
      <Link href="/" className="hidden font-semibold tracking-tight xl:block">
        {APP_NAME}
      </Link>
      <span className="hidden text-neutral-300 xl:block">/</span>
      <span className="max-w-48 truncate text-sm font-medium" title={project.name}>
        {project.name}
      </span>
      {project.status === "archived" ? <Badge variant="secondary">Archived</Badge> : null}
      {journey}
      <span className="text-neutral-300">·</span>
      <nav aria-label="Current screen" className="flex min-w-0 items-center gap-1.5 text-sm">
        {/* The category gives way to the journey chip below 2xl: the screen name matters more. */}
        <span className="text-muted-foreground hidden max-w-40 shrink-[3] truncate 2xl:block" title={categoryName}>
          {categoryName}
        </span>
        <ChevronRightIcon className="text-muted-foreground hidden size-3.5 shrink-0 2xl:block" />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex min-w-20 items-center gap-0.5 rounded-md px-1 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:outline-none"
              aria-label={`Screen menu: ${screen.displayName}`}
              data-testid="screen-menu"
            >
              <h1 className="truncate font-medium" title={screen.displayName}>
                {screen.displayName}
              </h1>
              <ChevronDownIcon className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            {onMarkDuplicate ? (
              <DropdownMenuItem onSelect={onMarkDuplicate} data-testid="screen-menu-duplicate">
                <CopyPlusIcon /> Mark screen as duplicate… <DropdownMenuShortcut>⇧D</DropdownMenuShortcut>
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem onSelect={onFixWithVenn} data-testid="screen-menu-venn">
              <WrenchIcon /> Fix with Venn proposal — this screen…
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={figmaFrameUrl(project.figmaFileKey, screen.figmaNodeId)} target="_blank" rel="noreferrer">
                <ExternalLinkIcon /> Open in Figma
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={copyLink}>
              <LinkIcon /> Copy link
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {screen.stateLabel ? <Badge variant="outline">{screen.stateLabel}</Badge> : null}
        {screen.variantKind ? <Badge variant="secondary">{screen.variantKind === "phone" ? "Phone" : "Full length"}</Badge> : null}
        {screenStatus}
      </nav>

      <div className="ml-auto flex shrink-0 items-center gap-1">
        <span className="text-muted-foreground px-1 text-sm tabular-nums" aria-live="polite">
          Step {index + 1} / {total}
        </span>
        <Hint label="Previous screen" keys="←">
          <Button variant="ghost" size="icon-sm" aria-label="Previous screen" onClick={onPrev} disabled={recheck ? !recheck.canPrev : index === 0}>
            <ChevronLeftIcon />
          </Button>
        </Hint>
        <Hint label="Next screen" keys="→">
          <Button variant="ghost" size="icon-sm" aria-label="Next screen" onClick={onNext} disabled={recheck ? !recheck.canNext : index >= total - 1}>
            <ChevronRightIcon />
          </Button>
        </Hint>
        {recheck ? (
          <>
            <span
              className="flex h-7 items-center gap-1.5 rounded-lg bg-indigo-50 px-2 text-sm font-medium whitespace-nowrap text-indigo-900 tabular-nums"
              aria-live="polite"
              data-testid="recheck-progress"
            >
              <RotateCcwIcon className="size-3.5" aria-hidden />
              Re-check: {recheck.done ?? "…"} / {recheck.total ?? "…"}
            </span>
            <Button variant="outline" size="sm" onClick={recheck.onExit}>
              <XIcon /> Exit re-check
            </Button>
          </>
        ) : (
          <div role="group" aria-label="Reviewed" className="flex items-center gap-1" data-tour="review-pills">
            {project.platforms.map((p) => (
              <ReviewPill
                key={p}
                label={PLATFORM_LABEL[p]}
                name={multi ? `Reviewed on ${PLATFORM_LABEL[p]}` : "Reviewed"}
                reviewed={screen.reviewed[p] !== null}
                shown={p === platform}
                multi={multi}
                readOnly={readOnly}
                onClick={() => onToggleReviewedFor(p)}
              />
            ))}
          </div>
        )}
        <Hint label="Map of all screens" keys="M">
          <Button variant="ghost" size="sm" onClick={onMap} aria-label="Map">
            <LayoutGridIcon /> <span className="hidden lg:inline">Map</span>
          </Button>
        </Hint>
        <Hint label="Dashboard">
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/p/${project.slug}/dashboard`} aria-label="Dashboard">
            <LinkPending>
              <LayoutDashboardIcon />
            </LinkPending>{" "}
            <span className="hidden lg:inline">Dashboard</span>
          </Link>
        </Button>
        </Hint>
        <Hint label="Features checklist">
          <Button variant="ghost" size="sm" asChild>
            <Link href={`/p/${project.slug}/features`} aria-label="Features">
              <LinkPending>
                <ListChecksIcon />
              </LinkPending>{" "}
              <span className="hidden xl:inline">Features</span>
            </Link>
          </Button>
        </Hint>
        <Hint label="Copy a link to this screen">
          <Button variant="ghost" size="sm" onClick={copyLink} aria-label="Share">
            <LinkIcon /> <span className="hidden lg:inline">Share</span>
          </Button>
        </Hint>
        <DropdownMenu>
          <Hint label="More">
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="More">
                <MoreHorizontalIcon />
              </Button>
            </DropdownMenuTrigger>
          </Hint>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuItem asChild>
              <a href={figmaFrameUrl(project.figmaFileKey, screen.figmaNodeId)} target="_blank" rel="noreferrer">
                <ExternalLinkIcon /> Open in Figma
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onFirst}>
              <SkipBackIcon /> Go to the first screen
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onExportClaude}>
              <PackageIcon /> Export for Claude…
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onFixWithVenn} data-testid="menu-fix-with-venn">
              <WrenchIcon /> Fix with Venn proposal — this screen…
            </DropdownMenuItem>
            {onMarkDuplicate ? (
              <DropdownMenuItem onSelect={onMarkDuplicate} data-testid="menu-mark-duplicate">
                <CopyPlusIcon /> Mark screen as duplicate… <DropdownMenuShortcut>⇧D</DropdownMenuShortcut>
              </DropdownMenuItem>
            ) : null}
            {onSetupClaude ? (
              <DropdownMenuItem onSelect={onSetupClaude} data-testid="menu-setup-claude">
                <SparklesIcon /> Set up Claude project…
              </DropdownMenuItem>
            ) : null}
            {readOnly ? null : (
              <DropdownMenuItem onSelect={onPasteFromClaude}>
                <SparklesIcon /> Paste from Claude…
              </DropdownMenuItem>
            )}
            {onDeleteScreen ? (
              <DropdownMenuItem variant="destructive" onSelect={onDeleteScreen}>
                <Trash2Icon /> Delete screen…
              </DropdownMenuItem>
            ) : null}
            {multi && !readOnly ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-muted-foreground text-xs">Review order</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={reviewOrder} onValueChange={(v) => onReviewOrder(v === "one" ? "one" : "both")}>
                  <DropdownMenuRadioItem value="both">Both platforms per screen</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="one">One platform at a time</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onHelp}>
              <HelpCircleIcon /> Help — tools &amp; shortcuts
            </DropdownMenuItem>
            {onGuide ? (
              <DropdownMenuItem onSelect={onGuide}>
                <MapIcon /> How Snagboard works
              </DropdownMenuItem>
            ) : null}
            {onShowTips ? (
              <DropdownMenuItem onSelect={onShowTips}>
                <LightbulbIcon /> Show tips again
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="hidden xl:block">
          <NameChip />
        </div>
      </div>
    </header>
  );
}

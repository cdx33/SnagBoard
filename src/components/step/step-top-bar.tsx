"use client";

import { CheckIcon, ChevronLeftIcon, CircleIcon, ChevronRightIcon, ExternalLinkIcon, KeyboardIcon, LayoutDashboardIcon, LayoutGridIcon, LinkIcon, MoreHorizontalIcon, SparklesIcon, RotateCcwIcon, SkipBackIcon, Trash2Icon, XIcon } from "lucide-react";
import Link from "next/link";
import { LinkPending } from "@/components/app/link-pending";
import type { ReactElement } from "react";
import { NameChip } from "@/components/app/name-chip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { APP_NAME } from "@/lib/app-name";
import { copyText } from "@/lib/clipboard";
import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import { figmaFrameUrl, type StepProject, type StepScreen } from "@/lib/step/types";

function Hint({ label, keys, children }: { label: string; keys?: string; children: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>
        {label}
        {keys ? <kbd className="ml-1.5 opacity-70">{keys}</kbd> : null}
      </TooltipContent>
    </Tooltip>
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
  onToggleReviewed,
  onMap,
  onShortcuts,
  onPasteSuggestions,
  onDeleteScreen,
  readOnly,
  recheck,
  platform,
}: {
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
  onToggleReviewed: () => void;
  onMap: () => void;
  onShortcuts: () => void;
  onPasteSuggestions: () => void;
  /** Team only (SPEC §2); absent for everyone else and when read-only. */
  onDeleteScreen?: () => void;
  readOnly: boolean;
  /** Re-check mode (SPEC §8): progress, own navigation limits, exit. Replaces the Reviewed button. */
  recheck?: { done: number | null; total: number | null; canPrev: boolean; canNext: boolean; onExit: () => void };
}) {
  const reviewed = screen.reviewed[platform] !== null;
  const multi = project.platforms.length > 1;
  const others = project.platforms.filter((p) => p !== platform);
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
      <span className="text-neutral-300">·</span>
      <nav aria-label="Current screen" className="flex min-w-0 items-center gap-1.5 text-sm">
        <span className="text-muted-foreground hidden max-w-40 truncate lg:block" title={categoryName}>
          {categoryName}
        </span>
        <ChevronRightIcon className="text-muted-foreground hidden size-3.5 shrink-0 lg:block" />
        <h1 className="truncate font-medium" title={screen.displayName}>
          {screen.displayName}
        </h1>
        {screen.stateLabel ? <Badge variant="outline">{screen.stateLabel}</Badge> : null}
        {screen.variantKind ? <Badge variant="secondary">{screen.variantKind === "phone" ? "Phone" : "Full length"}</Badge> : null}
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
        ) : readOnly ? null : (
          <Hint label={reviewed ? "Mark as not reviewed" : "Mark reviewed"} keys="R">
            <Button
              variant="outline"
              size="sm"
              aria-pressed={reviewed}
              onClick={onToggleReviewed}
              className="aria-pressed:border-green-600 aria-pressed:bg-green-600 aria-pressed:text-white aria-pressed:hover:bg-green-700"
            >
              {reviewed ? <CheckIcon aria-hidden /> : <CircleIcon aria-hidden />} {multi ? `Reviewed on ${PLATFORM_LABEL[platform]}` : "Reviewed"}
            </Button>
          </Hint>
        )}
        {multi && !recheck
          ? others.map((p) => (
              <span
                key={p}
                className="text-muted-foreground hidden items-center gap-0.5 px-1 text-xs whitespace-nowrap md:flex"
                data-testid={`reviewed-${p}`}
                title={screen.reviewed[p] ? `Reviewed on ${PLATFORM_LABEL[p]}` : `Not reviewed on ${PLATFORM_LABEL[p]} yet`}
              >
                {screen.reviewed[p] ? <CheckIcon className="size-3 text-green-700" aria-hidden /> : <CircleIcon className="size-3" aria-hidden />}
                {PLATFORM_LABEL[p]}
                <span className="sr-only">{screen.reviewed[p] ? " reviewed" : " not reviewed"}</span>
              </span>
            ))
          : null}
        <Hint label="Map of all screens" keys="M">
          <Button variant="ghost" size="sm" onClick={onMap}>
            <LayoutGridIcon /> <span className="hidden lg:inline">Map</span>
          </Button>
        </Hint>
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/p/${project.slug}/dashboard`}>
            <LinkPending>
              <LayoutDashboardIcon />
            </LinkPending>{" "}
            <span className="hidden lg:inline">Dashboard</span>
          </Link>
        </Button>
        <Hint label="Copy a link to this screen">
          <Button variant="ghost" size="sm" onClick={copyLink}>
            <LinkIcon /> <span className="hidden lg:inline">Share</span>
          </Button>
        </Hint>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="More">
              <MoreHorizontalIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuItem asChild>
              <a href={figmaFrameUrl(project.figmaFileKey, screen.figmaNodeId)} target="_blank" rel="noreferrer">
                <ExternalLinkIcon /> Open in Figma
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onFirst}>
              <SkipBackIcon /> Go to the first screen
            </DropdownMenuItem>
            {readOnly ? null : (
              <DropdownMenuItem onSelect={onPasteSuggestions}>
                <SparklesIcon /> Paste Claude suggestions
              </DropdownMenuItem>
            )}
            {onDeleteScreen ? (
              <DropdownMenuItem variant="destructive" onSelect={onDeleteScreen}>
                <Trash2Icon /> Delete screen…
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onShortcuts}>
              <KeyboardIcon /> Keyboard shortcuts
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="hidden xl:block">
          <NameChip />
        </div>
      </div>
    </header>
  );
}

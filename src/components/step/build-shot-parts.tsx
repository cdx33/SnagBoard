"use client";

import { AlertTriangleIcon, HistoryIcon, ImagePlusIcon, LayersIcon, Maximize2Icon, RefreshCwIcon, UploadIcon } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getJson } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { ASPECT_WARNING } from "@/lib/step/aspect";
import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import type { StepBuildShot } from "@/lib/step/types";
import { Lightbox, useLightbox } from "@/components/images/lightbox";
import { compareModes, type LightboxImage } from "@/components/images/types";

/** "Stitched from 3 screenshots" (SPEC §6.1 Stitch). */
export function stitchedLabel(shot: StepBuildShot): string | null {
  return shot.stitch ? `Stitched from ${shot.stitch.parts.length} screenshots` : null;
}

/**
 * Build pane when there is no build shot: drop, choose or paste (SPEC §6.1); 2–6 files at once go to the Stitch tray.
 * On a long screen Stitch leads. `readOnly` says why you can't.
 */
export function BuildDropZone({
  onChoose,
  onStitch,
  long = false,
  readOnly,
  platform = null,
}: {
  onChoose: () => void;
  onStitch: () => void;
  /** Long screen (taller than 1.5× the viewport): Stitch is the primary action. */
  long?: boolean;
  readOnly: false | "narrow" | "archived";
  /** "iOS" when the project checks two platforms (the shot is for that one). */
  platform?: string | null;
}) {
  if (readOnly) {
    return (
      <div className="text-muted-foreground flex h-full min-h-60 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-neutral-400 bg-white/60 p-6 text-center text-sm">
        <ImagePlusIcon className="size-6" />
        {readOnly === "archived"
          ? `No ${platform ? `${platform} ` : ""}build shot. This project is archived.`
          : `No ${platform ? `${platform} ` : ""}build shot yet. Use a wider window to add one.`}
      </div>
    );
  }
  return (
    <div
      data-testid="build-drop-zone"
      className="flex h-full min-h-60 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-neutral-400 bg-white/60 p-6 text-center"
    >
      <ImagePlusIcon className="text-muted-foreground size-8" />
      <div className="flex flex-col gap-1">
        <p className="font-medium">{platform ? `Add ${platform} screenshot` : "Add a build shot"}</p>
        <p className="text-muted-foreground text-sm">
          Drop a screenshot of the app here, choose a file, or paste it with <kbd className="font-sans">Ctrl/⌘ V</kbd>.
        </p>
        {long ? <p className="text-sm font-medium text-indigo-700">Long screen — add 2–6 overlapping screenshots and stitch them.</p> : null}
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {long ? (
          <>
            <Button onClick={onStitch}>
              <LayersIcon /> Stitch screenshots
            </Button>
            <Button variant="outline" onClick={onChoose}>
              <UploadIcon /> Choose file
            </Button>
          </>
        ) : (
          <>
            <Button variant="outline" onClick={onChoose}>
              <UploadIcon /> Choose file
            </Button>
            <Button variant="ghost" onClick={onStitch}>
              <LayersIcon /> Stitch screenshots
            </Button>
          </>
        )}
      </div>
      <p className="text-muted-foreground text-xs">PNG, JPG or WebP · up to 15 MB each · stitch 2–6 for a long screen</p>
    </div>
  );
}

/** Covers the build pane while a shot uploads. */
export function UploadingNotice() {
  return (
    <div role="status" className="absolute inset-0 z-10 flex items-center justify-center bg-white/70 text-sm font-medium backdrop-blur-[1px]">
      <span className="flex items-center gap-2 rounded-lg border bg-white px-3 py-2 shadow-sm">
        <RefreshCwIcon className="size-4 animate-spin" /> Uploading build shot…
      </span>
    </div>
  );
}

function HistoryList({
  slug,
  screenKey,
  platform,
  viewingId,
  onView,
  onRestitch,
  design,
}: {
  slug: string;
  screenKey: string;
  platform: Platform;
  viewingId: string | null;
  onView: (shot: StepBuildShot | null) => void;
  /** Absent when read-only. */
  onRestitch: ((shot: StepBuildShot) => void) | null;
  /** The screen's design (Lightbox: design vs each shot). */
  design: LightboxImage;
}) {
  const lightbox = useLightbox();
  const { data, error, isLoading } = useSWR(`/api/p/${slug}/s/${screenKey}/build-shots?platform=${platform}`, (url: string) =>
    getJson<{ buildShots: StepBuildShot[] }>(url).then((r) => r.buildShots),
  );
  if (isLoading) return <p className="text-muted-foreground p-2 text-sm">Loading…</p>;
  if (error || !data) return <p className="text-muted-foreground p-2 text-sm">Couldn&apos;t load the history. Try again.</p>;
  const label = (shot: StepBuildShot, i: number) => (i === 0 ? "Current" : `Older · round ${shot.round}`);
  return (
    <>
    {lightbox.props.open ? (
      <Lightbox
        {...lightbox.props}
        items={data.map((shot, i) => ({
          id: shot.id,
          title: `${PLATFORM_LABEL[platform]} build shot · ${label(shot, i)}`,
          subtitle: `${formatDateTime(shot.createdAt)}${shot.uploadedBy ? ` · ${shot.uploadedBy}` : ""}`,
          modes: compareModes(design, {
            src: shot.url,
            width: shot.width,
            height: shot.height,
            label: `${PLATFORM_LABEL[platform]} build · ${label(shot, i)}`,
            alt: `${PLATFORM_LABEL[platform]} build shot, ${label(shot, i)}`,
          }),
        }))}
      />
    ) : null}
    <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto" aria-label="Build shot history">
      {data.map((shot, i) => {
        const current = i === 0;
        const active = current ? viewingId === null : viewingId === shot.id;
        return (
          <li key={shot.id} className="flex items-center gap-1">
            <button
              type="button"
              aria-current={active ? "true" : undefined}
              onClick={() => onView(current ? null : shot)}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-md p-1.5 text-left hover:bg-neutral-100 aria-[current]:bg-indigo-50"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- storage URL, small preview */}
              <img src={shot.url} alt="" crossOrigin="anonymous" width={36} height={Math.round((36 * shot.height) / shot.width)} className="h-12 w-9 shrink-0 rounded border object-cover object-top" />
              <span className="flex min-w-0 flex-col text-xs">
                <span className="font-medium">{current ? "Current" : `Older · round ${shot.round}`}</span>
                <span className="text-muted-foreground">
                  {formatDateTime(shot.createdAt)}
                  {shot.uploadedBy ? ` · ${shot.uploadedBy}` : ""}
                </span>
                {shot.stitch ? <span className="text-indigo-700">{stitchedLabel(shot)}</span> : null}
              </span>
            </button>
            {shot.stitch && onRestitch ? (
              <Button variant="ghost" size="xs" onClick={() => onRestitch(shot)} aria-label={`Re-stitch ${label(shot, i).toLowerCase()} build shot`}>
                Re-stitch
              </Button>
            ) : null}
            <Button variant="ghost" size="icon-sm" aria-label={`Enlarge ${label(shot, i).toLowerCase()} build shot`} title="Enlarge" onClick={() => lightbox.open(i)}>
              <Maximize2Icon />
            </Button>
          </li>
        );
      })}
      {data.length === 1 ? <li className="text-muted-foreground px-1.5 pt-1 text-xs">No older build shots.</li> : null}
    </ul>
    </>
  );
}

/** Build pane header: older-shot banner, aspect warning, stitched chip, Replace, Stitch… and History (SPEC §6.1). */
export function BuildShotHeader({
  slug,
  screenKey,
  platform,
  viewing,
  shown,
  aspectWarning,
  onBackToCurrent,
  onView,
  onReplace,
  onStitch,
  onRestitch,
  readOnly,
  design,
}: {
  /** The shot on the canvas (current or the older one being viewed). */
  shown: StepBuildShot;
  onStitch: () => void;
  onRestitch: (shot: StepBuildShot) => void;
  design: LightboxImage;
  slug: string;
  screenKey: string;
  platform: Platform;
  viewing: StepBuildShot | null;
  aspectWarning: boolean;
  onBackToCurrent: () => void;
  onView: (shot: StepBuildShot | null) => void;
  onReplace: () => void;
  readOnly: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {viewing ? (
        <span className="flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-amber-900">
          Viewing an older build shot ·
          <button type="button" className="font-medium underline underline-offset-2" onClick={onBackToCurrent}>
            Back to current
          </button>
        </span>
      ) : null}
      {aspectWarning ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="flex items-center gap-1 text-amber-700" tabIndex={0}>
              <AlertTriangleIcon className="size-3.5" /> Different size
            </span>
          </TooltipTrigger>
          <TooltipContent>{ASPECT_WARNING}</TooltipContent>
        </Tooltip>
      ) : null}
      {shown.stitch ? (
        <Tooltip>
          <TooltipTrigger asChild>
            {readOnly ? (
              <span className="flex items-center gap-1 text-indigo-700" tabIndex={0} data-testid="stitched-chip">
                <LayersIcon className="size-3.5" /> Stitched · {shown.stitch.parts.length}
              </span>
            ) : (
              <Button variant="ghost" size="xs" className="text-indigo-700" onClick={() => onRestitch(shown)} data-testid="stitched-chip">
                <LayersIcon /> Stitched · {shown.stitch.parts.length}
              </Button>
            )}
          </TooltipTrigger>
          <TooltipContent>{stitchedLabel(shown)}{readOnly ? "" : " — click to re-stitch"}</TooltipContent>
        </Tooltip>
      ) : null}
      {readOnly ? null : (
        <>
          <Button variant="ghost" size="xs" onClick={onReplace}>
            <UploadIcon /> Replace build shot
          </Button>
          <Button variant="ghost" size="xs" onClick={onStitch} aria-label="Stitch screenshots" title="Stitch 2–6 screenshots of a long screen">
            <LayersIcon /> <span className="hidden 2xl:inline">Stitch…</span>
          </Button>
        </>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="xs">
            <HistoryIcon /> History
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          className="w-72 p-2"
          // The Lightbox (a dialog above) takes focus: that must not close the history.
          onInteractOutside={(e) => {
            if (e.target instanceof Element && e.target.closest("[role=dialog]")) e.preventDefault();
          }}
        >
          {open ? (
            <HistoryList
              slug={slug}
              screenKey={screenKey}
              platform={platform}
              viewingId={viewing?.id ?? null}
              design={design}
              onView={(shot) => {
                onView(shot);
                setOpen(false);
              }}
              onRestitch={
                readOnly
                  ? null
                  : (shot) => {
                      onRestitch(shot);
                      setOpen(false);
                    }
              }
            />
          ) : null}
        </PopoverContent>
      </Popover>
    </>
  );
}

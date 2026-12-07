"use client";

import { cn } from "cn";
import { ChevronDownIcon, HandIcon, LayersIcon, LinkIcon, MessageSquarePlusIcon, MinusIcon, PanelLeftIcon, PipetteIcon, PlusIcon, TypeIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { StepPrefs } from "@/hooks/use-project-prefs";
import { stepZoom, ZOOM_PRESETS, zoomLabel, type ZoomSetting } from "@/lib/step/zoom";
import type { CanvasTool } from "./canvas-coords";

function Toggle({
  pressed,
  onClick,
  label,
  shortcut,
  disabled,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          aria-pressed={pressed}
          disabled={disabled}
          onClick={onClick}
          className="aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700"
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut ? <kbd className="ml-1.5 opacity-70">{shortcut}</kbd> : null}
      </TooltipContent>
    </Tooltip>
  );
}

const Divider = () => <div className="mx-1 h-5 w-px bg-neutral-200" />;

/** Floating canvas toolbar: tools (Comment / Hand / Colour picker), issue filter, zoom, sync scroll, overlay (+ Align), specs. */
export function CanvasToolbar({
  zoom,
  zoomSetting,
  onZoom,
  tool,
  onTool,
  canComment,
  extra,
  prefs,
  setPrefs,
  hasBuild,
  narrow,
  overlayControls,
}: {
  zoom: number;
  zoomSetting: ZoomSetting;
  onZoom: (z: ZoomSetting) => void;
  tool: CanvasTool;
  onTool: (tool: CanvasTool) => void;
  canComment: boolean;
  extra?: ReactNode;
  prefs: StepPrefs;
  setPrefs: (change: Partial<StepPrefs>) => void;
  hasBuild: boolean;
  narrow: boolean;
  /** Extra controls while Overlay is on (Align). */
  overlayControls?: ReactNode;
}) {
  const overlayOn = prefs.overlay && hasBuild && !narrow;
  return (
    <div
      role="toolbar"
      aria-label="Canvas tools"
      className="absolute bottom-4 left-1/2 z-20 flex max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap items-center gap-0.5 rounded-xl border bg-white p-1 shadow-md"
    >
      {canComment ? (
        <Toggle pressed={tool === "comment"} onClick={() => onTool("comment")} label="Comment tool" shortcut="C">
          <MessageSquarePlusIcon />
        </Toggle>
      ) : null}
      <Toggle pressed={tool === "hand"} onClick={() => onTool(tool === "hand" && canComment ? "comment" : "hand")} label="Hand tool" shortcut="H">
        <HandIcon />
      </Toggle>
      {narrow ? null : (
        <Toggle
          pressed={tool === "picker"}
          onClick={() => onTool(tool === "picker" ? "comment" : "picker")}
          label="Colour picker"
          shortcut="I"
        >
          <PipetteIcon />
        </Toggle>
      )}
      {extra ? (
        <>
          <Divider />
          {extra}
        </>
      ) : null}
      <Divider />
      <Button variant="ghost" size="icon-sm" aria-label="Zoom out" onClick={() => onZoom(stepZoom(zoom, -1))}>
        <MinusIcon />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" aria-label={`Zoom: ${zoomLabel(zoom)}`} className="min-w-20 tabular-nums">
            {zoomSetting === "fit" ? "Fit" : zoomLabel(zoom)}
            <ChevronDownIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" side="top">
          <DropdownMenuRadioGroup
            value={zoomSetting === "fit" ? "fit" : String(zoomSetting)}
            onValueChange={(v) => onZoom(v === "fit" ? "fit" : Number(v))}
          >
            <DropdownMenuRadioItem value="fit">Fit width · 0</DropdownMenuRadioItem>
            {ZOOM_PRESETS.map((p) => (
              <DropdownMenuRadioItem key={p} value={String(p)}>
                {zoomLabel(p)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button variant="ghost" size="icon-sm" aria-label="Zoom in" onClick={() => onZoom(stepZoom(zoom, 1))}>
        <PlusIcon />
      </Button>
      {narrow ? null : (
        <>
          <Divider />
          <Toggle
            pressed={prefs.sync}
            onClick={() => setPrefs({ sync: !prefs.sync })}
            label="Sync scroll"
            disabled={!hasBuild || overlayOn}
          >
            <LinkIcon />
          </Toggle>
          <Toggle pressed={overlayOn} onClick={() => setPrefs({ overlay: !prefs.overlay })} label="Overlay build on design" shortcut="O" disabled={!hasBuild}>
            <LayersIcon />
          </Toggle>
          {overlayOn ? (
            <div className="flex items-center gap-2 px-2">
              <label className="text-muted-foreground flex items-center gap-2 text-xs">
                Opacity
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(prefs.opacity * 100)}
                  onChange={(e) => setPrefs({ opacity: Number(e.target.value) / 100 })}
                  className="w-24 accent-indigo-600"
                  aria-label="Build shot opacity"
                />
                <span className="w-9 tabular-nums">{Math.round(prefs.opacity * 100)} %</span>
              </label>
              <Button
                variant="ghost"
                size="sm"
                aria-pressed={prefs.difference}
                onClick={() => setPrefs({ difference: !prefs.difference })}
                className={cn("aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700")}
              >
                Difference
              </Button>
              {overlayControls}
            </div>
          ) : null}
        </>
      )}
      <Divider />
      <Toggle pressed={prefs.specsOverlay} onClick={() => setPrefs({ specsOverlay: !prefs.specsOverlay })} label="Specs overlay" shortcut="S">
        <TypeIcon />
      </Toggle>
      {narrow ? null : (
        <Toggle pressed={prefs.legend} onClick={() => setPrefs({ legend: !prefs.legend })} label="Specs legend">
          <PanelLeftIcon />
        </Toggle>
      )}
    </div>
  );
}

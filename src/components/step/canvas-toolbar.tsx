"use client";

import { cn } from "cn";
import {
  ChevronDownIcon,
  HandIcon,
  LinkIcon,
  ListChecksIcon,
  MessageSquarePlusIcon,
  MinusIcon,
  MoveIcon,
  PanelLeftIcon,
  PanelRightIcon,
  PipetteIcon,
  PlusIcon,
  TypeIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Hint } from "@/components/app/hint";
import { Segmented } from "@/components/app/segmented";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { StepPrefs } from "@/hooks/use-project-prefs";
import { stepZoom, ZOOM_PRESETS, zoomLabel, type ZoomSetting } from "@/lib/step/zoom";
import type { CanvasTool } from "./canvas-coords";

function ToolButton({
  pressed,
  onClick,
  label,
  shortcut,
  disabled,
  children,
}: {
  pressed?: boolean;
  onClick: () => void;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Hint label={label} keys={shortcut}>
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
    </Hint>
  );
}

/** A labelled group of controls (Tools, Show, Zoom, Compare, Panels). */
function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col items-center gap-0.5">
      <span aria-hidden className="text-[10px] leading-none font-semibold tracking-wide text-neutral-500 uppercase">
        {label}
      </span>
      <div className="flex h-8 items-center gap-0.5">{children}</div>
    </div>
  );
}

const Separator = () => <div aria-hidden className="mx-1 w-px self-stretch bg-neutral-200" />;

export type CompareMode = "side" | "overlay";

/**
 * Floating canvas toolbar (SPEC §6.1): labelled groups Tools · Show · Zoom · Compare · Panels · ?. Every icon
 * button has a "Name · key" tooltip.
 */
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
  align,
  help,
  showPanelToggle,
}: {
  zoom: number;
  zoomSetting: ZoomSetting;
  onZoom: (z: ZoomSetting) => void;
  tool: CanvasTool;
  onTool: (tool: CanvasTool) => void;
  canComment: boolean;
  /** "Show" group: the pins filter. */
  extra?: ReactNode;
  prefs: StepPrefs;
  setPrefs: (change: Partial<StepPrefs>) => void;
  hasBuild: boolean;
  narrow: boolean;
  /** Align button state (absent on read-only layouts). */
  align?: { active: boolean; onToggle: () => void } | null;
  /** The "?" button + its Tools & shortcuts popover. */
  help?: ReactNode;
  /** Side panel toggle (desktop). */
  showPanelToggle?: boolean;
}) {
  const overlayOn = prefs.overlay && hasBuild && !narrow;
  const compare: CompareMode = overlayOn ? "overlay" : "side";
  const zoomName = zoomSetting === "fit" ? "Fit" : zoomSetting === "fit-width" ? "Fit width" : zoomLabel(zoom);
  return (
    <div
      role="toolbar"
      aria-label="Canvas tools"
      data-tour="toolbar"
      className="pointer-events-auto flex max-w-full flex-wrap items-stretch justify-center gap-x-0.5 gap-y-1 rounded-xl border bg-white px-2 py-1.5 shadow-md"
    >
      <Group label="Tools">
        {canComment ? (
          <ToolButton pressed={tool === "comment"} onClick={() => onTool("comment")} label="Comment" shortcut="C">
            <MessageSquarePlusIcon />
          </ToolButton>
        ) : null}
        <ToolButton pressed={tool === "hand"} onClick={() => onTool(tool === "hand" && canComment ? "comment" : "hand")} label="Hand" shortcut="H">
          <HandIcon />
        </ToolButton>
        {narrow ? null : (
          <ToolButton pressed={tool === "picker"} onClick={() => onTool(tool === "picker" ? "comment" : "picker")} label="Colour picker" shortcut="I">
            <PipetteIcon />
          </ToolButton>
        )}
      </Group>
      {extra ? (
        <>
          <Separator />
          <Group label="Show">{extra}</Group>
        </>
      ) : null}
      <Separator />
      <Group label="Zoom">
        <ToolButton onClick={() => onZoom(stepZoom(zoom, -1))} label="Zoom out" shortcut="−">
          <MinusIcon />
        </ToolButton>
        <DropdownMenu>
          <Hint label={`Zoom: ${zoomName === "Fit" ? "Fit screen" : zoomName} (${zoomLabel(zoom)})`} keys="0 = fit">
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" aria-label={`Zoom: ${zoomLabel(zoom)}`} className="min-w-16 px-2 tabular-nums">
                {zoomName}
                <ChevronDownIcon />
              </Button>
            </DropdownMenuTrigger>
          </Hint>
          <DropdownMenuContent align="center" side="top">
            <DropdownMenuRadioGroup
              value={typeof zoomSetting === "number" ? String(zoomSetting) : zoomSetting}
              onValueChange={(v) => onZoom(v === "fit" || v === "fit-width" ? v : Number(v))}
            >
              <DropdownMenuRadioItem value="fit">Fit screen · 0</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="fit-width">Fit width</DropdownMenuRadioItem>
              {ZOOM_PRESETS.map((p) => (
                <DropdownMenuRadioItem key={p} value={String(p)}>
                  {zoomLabel(p)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <ToolButton onClick={() => onZoom(stepZoom(zoom, 1))} label="Zoom in" shortcut="+">
          <PlusIcon />
        </ToolButton>
      </Group>
      {narrow ? null : (
        <>
          <Separator />
          <Group label="Compare">
            <Segmented
              label="Compare mode"
              value={compare}
              disabled={!hasBuild}
              onChange={(m) => setPrefs({ overlay: m === "overlay" })}
              options={[
                { value: "side", label: "Side by side", hint: "Design left, build right · O" },
                { value: "overlay", label: "Overlay", hint: "Build on top of the design · O" },
              ]}
            />
            {overlayOn ? (
              <>
                <label className="text-muted-foreground ml-1 flex items-center gap-1.5 text-xs" title="Build shot opacity">
                  <span className="sr-only">Opacity</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(prefs.opacity * 100)}
                    onChange={(e) => setPrefs({ opacity: Number(e.target.value) / 100 })}
                    className="w-16 accent-indigo-600"
                    aria-label="Build shot opacity"
                  />
                  <span className="w-8 text-right tabular-nums">{Math.round(prefs.opacity * 100)}%</span>
                </label>
                <Hint label="Difference: matching pixels go black">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-pressed={prefs.difference}
                    onClick={() => setPrefs({ difference: !prefs.difference })}
                    className="px-2 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700"
                  >
                    Difference
                  </Button>
                </Hint>
              </>
            ) : (
              <ToolButton pressed={prefs.sync} onClick={() => setPrefs({ sync: !prefs.sync })} label="Sync scroll" disabled={!hasBuild}>
                <LinkIcon />
              </ToolButton>
            )}
            {align ? (
              <Hint label="Align the screenshot to the design" keys="A">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-pressed={align.active}
                  disabled={!hasBuild}
                  onClick={align.onToggle}
                  className={cn("px-2 aria-pressed:bg-indigo-600 aria-pressed:text-white aria-pressed:hover:bg-indigo-700")}
                >
                  <MoveIcon />
                  Align
                </Button>
              </Hint>
            ) : null}
          </Group>
        </>
      )}
      <Separator />
      <Group label="Panels">
        <ToolButton pressed={prefs.specsOverlay} onClick={() => setPrefs({ specsOverlay: !prefs.specsOverlay })} label="Specs outlines" shortcut="S">
          <TypeIcon />
        </ToolButton>
        <ToolButton pressed={prefs.featureOutlines} onClick={() => setPrefs({ featureOutlines: !prefs.featureOutlines })} label="Feature outlines" shortcut="F">
          <ListChecksIcon />
        </ToolButton>
        {narrow ? null : (
          <ToolButton pressed={prefs.legend} onClick={() => setPrefs({ legend: !prefs.legend })} label="Specs legend">
            <PanelLeftIcon />
          </ToolButton>
        )}
        {showPanelToggle ? (
          <ToolButton pressed={prefs.panelOpen} onClick={() => setPrefs({ panelOpen: !prefs.panelOpen })} label="Side panel">
            <PanelRightIcon />
          </ToolButton>
        ) : null}
      </Group>
      {help ? (
        <>
          <Separator />
          <div className="flex items-end">{help}</div>
        </>
      ) : null}
    </div>
  );
}

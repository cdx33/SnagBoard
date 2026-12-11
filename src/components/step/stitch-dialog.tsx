"use client";

import { cn } from "cn";
import { AlertTriangleIcon, GripHorizontalIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { LIMITS } from "@shared/constants";
import type { StitchAnalysis } from "@/lib/stitch/analyze";
import { analyze, prepare, renderStitch, sizeWarnings, StitchError, type PartInput } from "@/lib/stitch/browser";
import { describeError, partLabel, StitchDecodeError } from "@/lib/stitch/errors";
import { adjustSeam, clampOverlap, maxOverlap, scaledHeight, stitchLayout, tooTall, type StitchGeometry } from "@/lib/stitch/layout";
import { LOW_CONFIDENCE, type BuildShotStitch, type StitchSeam } from "@/lib/stitch/types";
import type { StitchItem } from "./use-stitch";
import type { StitchedUpload } from "./use-build-shot-upload";

/** Display width of each column in the preview. */
const COLUMN = 300;

interface Loaded {
  /** Each screenshot's size (the pixels are decoded again when Use this renders). */
  parts: { width: number; height: number }[];
  inputs: PartInput[];
  width: number;
  analysis: StitchAnalysis;
}

type Mode = "sticky" | "plain";
interface SeamSets {
  sticky: StitchSeam[];
  plain: StitchSeam[];
}

function fromAnalysis(a: StitchAnalysis): SeamSets {
  const seams = (list: StitchAnalysis["sticky"]) => list.map((s) => ({ overlap: s.overlap, auto: s.overlap, confidence: s.confidence }));
  return { sticky: seams(a.sticky), plain: seams(a.plain) };
}

/** A saved part (re-stitch) from storage, read in CORS mode so the canvas is never tainted. */
async function fetchSaved(item: StitchItem, index: number): Promise<Blob> {
  const label = partLabel(index, item.name);
  const fail = (reason: string, attempt: { name: string; message: string }): never => {
    const failure = { index, name: item.name, type: "", size: 0, looksLike: "file", attempts: [{ method: "fetch", ...attempt }] };
    console.error("[stitch] couldn't load a saved screenshot", { ...failure, url: item.src });
    throw new StitchDecodeError(`${label} couldn't be loaded from storage: ${reason}`, failure);
  };
  let res: Response;
  try {
    // `no-cache` revalidates: a copy cached by a plain <img> (no CORS headers) would otherwise be reused and refused.
    res = await fetch(item.src, { mode: "cors", credentials: "omit", cache: "no-cache" });
  } catch (e) {
    return fail("check your connection (or the storage's CORS settings) and try again.", describeError(e));
  }
  if (!res.ok) return fail(`storage answered ${res.status}. Try again.`, { name: "HTTPError", message: `${res.status} ${res.statusText}` });
  return res.blob();
}

async function load(items: readonly StitchItem[]): Promise<Loaded> {
  // Decode from the original File / Blob in the browser; only saved parts (re-stitch) are fetched.
  const inputs: PartInput[] = [];
  for (const [index, item] of items.entries()) {
    inputs.push({ blob: item.file ?? (await fetchSaved(item, index)), target: { index, name: item.name, label: partLabel(index, item.name) } });
  }
  const prepared = await prepare(inputs);
  const analysis = await analyze(prepared.grays);
  return { parts: prepared.parts, inputs, width: prepared.width, analysis };
}

/**
 * Stitch preview (SPEC §6.1 Stitch): the stitched result beside the long design at the same width, seams with handles
 * (drag, ↑/↓, Shift = 10 px), Keep sticky bars, Use this / Cancel. Seam moves only change CSS until Use this renders.
 */
export function StitchDialog({
  open,
  onOpenChange,
  items,
  initial,
  design,
  onUse,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly StitchItem[];
  /** Re-stitch: the saved stitch (its seams and sticky choice win over the detected ones). */
  initial: BuildShotStitch | null;
  design: { url: string; width: number; height: number };
  onUse: (upload: StitchedUpload) => Promise<boolean>;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("sticky");
  const [seams, setSeams] = useState<SeamSets>({ sticky: [], plain: [] });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    // Mounted per stitch session (the step view renders it only while one is open), so state starts fresh.
    let alive = true;
    load(items)
      .then((l) => {
        if (!alive) return;
        const sets = fromAnalysis(l.analysis);
        // Re-stitch: the saved seams for the saved mode (when they still fit these parts).
        if (initial && initial.seams.length === l.parts.length - 1) {
          sets[initial.keepSticky ? "sticky" : "plain"] = initial.seams;
        }
        setSeams(sets);
        setMode(initial && !initial.keepSticky ? "plain" : "sticky");
        setLoaded(initial ? { ...l, analysis: { ...l.analysis, bands: initial.bands } } : l);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        if (!(e instanceof StitchError)) console.error("[stitch] couldn't prepare the screenshots", e);
        setError(e instanceof StitchError ? e.message : `Couldn't read the screenshots (${describeError(e).message}). Try again.`);
      });
    return () => {
      alive = false;
    };
  }, [initial, items, open]);

  const geometry: StitchGeometry | null = useMemo(
    () =>
      loaded
        ? { width: loaded.width, parts: loaded.parts, seams: seams[mode], bands: loaded.analysis.bands, keepSticky: mode === "sticky" }
        : null,
    [loaded, mode, seams],
  );
  const layout = useMemo(() => (geometry ? stitchLayout(geometry) : null), [geometry]);
  const warnings = useMemo(() => (loaded ? sizeWarnings(loaded.parts) : []), [loaded]);
  const k = loaded ? COLUMN / loaded.width : 1;
  const designH = (COLUMN * design.height) / design.width;
  const overLimit = layout ? tooTall(layout.height) : false;

  const move = (i: number, delta: number) => {
    if (!geometry) return;
    const next = adjustSeam(geometry, i, delta).seams as StitchSeam[];
    setSeams((s) => ({ ...s, [mode]: next }));
  };
  const setOverlap = (i: number, overlap: number) => {
    if (!geometry) return;
    setSeams((s) => ({ ...s, [mode]: s[mode].map((x, j) => (j === i ? { ...x, overlap: clampOverlap(geometry, i, overlap) } : x)) }));
  };

  const use = async () => {
    if (!loaded || !geometry) return;
    setSaving(true);
    setSaveError(null);
    try {
      const image = await renderStitch(loaded.inputs, geometry);
      const saved = await onUse({
        parts: items.map((item, i) =>
          item.saved ? { saved: item.saved } : { file: item.file!, width: loaded.parts[i]!.width, height: loaded.parts[i]!.height },
        ),
        image,
        stitch: { v: 1, width: loaded.width, seams: seams[mode], bands: loaded.analysis.bands, keepSticky: mode === "sticky" },
      });
      if (saved) onOpenChange(false);
    } catch (e) {
      if (!(e instanceof StitchError)) console.error("[stitch] couldn't build the stitched image", e);
      setSaveError(e instanceof StitchError ? e.message : `Couldn't build the stitched image (${describeError(e).message}). Try again.`);
    } finally {
      setSaving(false);
    }
  };

  const bands = loaded?.analysis.bands;
  return (
    <Dialog open={open} onOpenChange={(o) => (saving ? undefined : onOpenChange(o))}>
      <DialogContent className="flex max-h-[94vh] flex-col gap-3 sm:max-w-3xl" data-testid="stitch-dialog">
        <DialogHeader>
          <DialogTitle>{initial ? "Re-stitch screenshots" : `Stitch ${items.length} screenshots`}</DialogTitle>
          <DialogDescription>
            Check each seam against the design. Drag a seam, or click it and use ↑ / ↓ (Shift = 10 px). Then click Use this.
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">
            {error}
          </p>
        ) : !loaded || !layout || !geometry ? (
          <p role="status" className="text-muted-foreground flex items-center gap-2 p-6 text-sm">
            <RefreshCwIcon className="size-4 animate-spin" /> Finding the overlaps…
          </p>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border bg-neutral-100" data-testid="stitch-preview">
              <div className="sticky top-0 z-20 grid grid-cols-2 gap-6 border-b bg-neutral-100/95 px-6 py-1.5 text-xs font-medium tracking-wide text-neutral-500 uppercase">
                <span>Design</span>
                <span>Stitched build shot</span>
              </div>
              <div className="grid grid-cols-2 justify-items-center gap-6 p-6">
                {/* eslint-disable-next-line @next/next/no-img-element -- storage URL with explicit size */}
                <img src={design.url} alt="Design" width={COLUMN} height={designH} className="block self-start bg-white shadow-sm" style={{ width: COLUMN, height: designH }} />
                <div className="relative self-start bg-white shadow-sm" style={{ width: COLUMN, height: layout.height * k }} data-testid="stitch-result">
                  {layout.segments.map((s) => (
                    <div key={s.part} className="absolute inset-x-0 overflow-hidden" style={{ top: s.dstY * k, height: s.height * k }}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- local object URL / storage URL */}
                      <img
                        src={items[s.part]!.src}
                        alt={`Screenshot ${s.part + 1}`}
                        crossOrigin={items[s.part]!.file ? undefined : "anonymous"}
                        draggable={false}
                        className="pointer-events-none absolute left-0 max-w-none select-none"
                        style={{ width: COLUMN, height: scaledHeight(loaded.parts[s.part]!, loaded.width) * k, top: -s.srcY * k }}
                      />
                      <span className="absolute top-1 left-1 rounded bg-black/60 px-1.5 text-[11px] font-medium text-white">{s.part + 1}</span>
                    </div>
                  ))}
                  {layout.segments.slice(1).map((s, i) => (
                    <SeamHandle
                      key={i}
                      index={i}
                      y={s.dstY * k}
                      scale={k}
                      seam={seams[mode][i]!}
                      max={maxOverlap(geometry, i)}
                      onMove={(delta) => move(i, delta)}
                      onSet={(overlap) => setOverlap(i, overlap)}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-start gap-x-6 gap-y-2 text-sm">
              <div className="flex items-center gap-2">
                <Checkbox id="stitch-sticky" checked={mode === "sticky"} onCheckedChange={(v) => setMode(v === true ? "sticky" : "plain")} />
                <Label htmlFor="stitch-sticky" className="font-normal">
                  Keep sticky bars
                </Label>
                <span className="text-muted-foreground text-xs">
                  {mode === "plain"
                    ? "Off — screenshots joined as they are"
                    : bands && (bands.top || bands.bottom)
                      ? `Top bar ${bands.top} px on the first, bottom bar ${bands.bottom} px on the last`
                      : "No fixed bars found"}
                </span>
              </div>
              <span className={cn("text-muted-foreground ml-auto text-xs", overLimit && "font-medium text-red-700")} data-testid="stitch-size">
                {loaded.width.toLocaleString("en")} × {layout.height.toLocaleString("en")} px
              </span>
            </div>
            {overLimit || warnings.length || saveError ? (
              <ul className="flex flex-col gap-1 text-sm" aria-live="polite">
                {overLimit ? (
                  <li role="alert" className="text-red-700">
                    Taller than {LIMITS.stitchMaxHeight.toLocaleString("en")} px — use fewer screenshots or more overlap.
                  </li>
                ) : null}
                {warnings.map((w) => (
                  <li key={w} className="flex items-center gap-1.5 text-amber-800">
                    <AlertTriangleIcon className="size-3.5" /> {w}
                  </li>
                ))}
                {saveError ? (
                  <li role="alert" className="text-red-700">
                    {saveError}
                  </li>
                ) : null}
              </ul>
            ) : null}
          </>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void use()} disabled={!layout || overLimit || saving}>
            {saving ? "Saving…" : "Use this"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One seam: a line across the stitched image with a grab handle (`role="slider"` over the overlap in px). */
function SeamHandle({
  index,
  y,
  scale,
  seam,
  max,
  onMove,
  onSet,
}: {
  index: number;
  y: number;
  scale: number;
  seam: StitchSeam;
  max: number;
  onMove: (delta: number) => void;
  onSet: (overlap: number) => void;
}) {
  const drag = useRef<{ y: number; overlap: number } | null>(null);
  const low = seam.confidence < LOW_CONFIDENCE;
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    if (e.key === "ArrowDown") onMove(step);
    else if (e.key === "ArrowUp") onMove(-step);
    else return;
    e.preventDefault();
  };
  const onDown = (e: PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, overlap: seam.overlap };
  };
  const onMovePointer = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (d) onSet(d.overlap - Math.round((e.clientY - d.y) / scale));
  };
  const end = () => {
    drag.current = null;
  };
  return (
    <div className="absolute inset-x-0 z-10" style={{ top: y }} data-testid={`stitch-seam-${index + 1}`} data-low={low || undefined}>
      <div className={cn("absolute inset-x-0 -top-px h-0.5", low ? "bg-amber-500" : "bg-indigo-500")} />
      <button
        type="button"
        role="slider"
        aria-label={`Seam ${index + 1} overlap`}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={seam.overlap}
        aria-valuetext={`${seam.overlap} px overlap${low ? ", check this seam" : ""}`}
        aria-orientation="vertical"
        title="Drag, or use ↑ / ↓ (Shift = 10 px)"
        onKeyDown={onKey}
        onPointerDown={onDown}
        onPointerMove={onMovePointer}
        onPointerUp={end}
        onPointerCancel={end}
        className={cn(
          "absolute -top-3 -right-3 flex h-6 cursor-ns-resize touch-none items-center gap-1 rounded-full border bg-white px-2 text-[11px] font-medium shadow-sm focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none",
          low ? "border-amber-500 text-amber-900" : "border-indigo-500 text-indigo-900",
        )}
      >
        <GripHorizontalIcon className="size-3.5" />
        {seam.overlap} px
      </button>
      {low ? (
        <span className="absolute -top-3 left-2 flex h-6 items-center gap-1 rounded-full bg-amber-100 px-2 text-[11px] font-medium text-amber-900 shadow-sm">
          <AlertTriangleIcon className="size-3" /> {seam.confidence === 0 && seam.overlap === 0 ? "No overlap found — check this seam" : "Check this seam"}
        </span>
      ) : null}
    </div>
  );
}

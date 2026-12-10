"use client";

import { CheckIcon, CopyIcon, XIcon } from "lucide-react";
import { parentText, specText, type IssueElement } from "@shared/element";
import { fontLine, plainSpecLine, specLine, type ExpectedSpecs } from "@shared/expected-specs";
import { Button } from "@/components/ui/button";
import { hexDeltaE, isColorMatch } from "@/lib/step/color";
import { formatPx, SIDES, type Measurement } from "@/lib/step/measure";
import { copyWithToast, Swatch } from "./copy-toast";
import { NodeKindIcon } from "./node-kind-icon";
import type { InspectHit } from "./use-inspector";

const SIDE_ARROW = { top: "↑", bottom: "↓", left: "←", right: "→" } as const;

function CopyButton({ value, label, swatch }: { value: string; label: string; swatch?: string | null }) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label={`Copy ${label}`}
      title={`Copy ${label}`}
      onClick={() => void copyWithToast(value, { label: value, swatch })}
    >
      <CopyIcon />
    </Button>
  );
}

function ColorRow({ hex, name, label }: { hex: string; name: string | null; label?: string }) {
  return (
    <div className="flex items-center gap-2">
      <Swatch hex={hex} />
      {label ? <span className="text-muted-foreground w-16 shrink-0">{label}</span> : null}
      <span className="font-mono" data-testid={label ? undefined : "inspector-hex"}>
        {hex}
      </span>
      {name ? <span className="text-muted-foreground min-w-0 truncate">{name}</span> : null}
      <span className="ml-auto">
        <CopyButton value={hex} label={hex} swatch={hex} />
      </span>
    </div>
  );
}

function Spec({ specs }: { specs: ExpectedSpecs }) {
  const size = `${formatPx(specs.box.w)} × ${formatPx(specs.box.h)}`;
  if (specs.kind === "layer") {
    return <p className="text-muted-foreground tabular-nums">Size {size}</p>;
  }
  const f = specs.font;
  return (
    <div className="flex flex-col gap-1">
      <p className="font-medium" data-testid="inspector-font">
        {f.family} {f.style}
        <span className="text-muted-foreground font-normal"> · {f.weight}</span>
      </p>
      <p className="text-muted-foreground tabular-nums" data-testid="inspector-size">
        {formatPx(f.size)}/{f.lineHeightPx === null ? "auto" : formatPx(f.lineHeightPx)} · ls {formatPx(f.letterSpacingPx)} · {size}
      </p>
      {specs.styleName ? <p className="text-muted-foreground truncate">Style {specs.styleName}</p> : null}
      {specs.color ? <ColorRow hex={specs.color} name={specs.colorName} /> : null}
    </div>
  );
}

/** A tree node (B16): name, kind, path, then its spec by kind (text keeps the font rows). */
function TreeElement({ el, specs }: { el: IssueElement; specs: ExpectedSpecs | null }) {
  const spec = specText(el);
  const parent = parentText(el);
  const fill = el.spec?.fills?.[0];
  return (
    <>
      <p className="flex items-center gap-2">
        <NodeKindIcon kind={el.kind} type={el.type} className="text-muted-foreground" />
        <span className="truncate font-medium" title={el.name} data-testid="inspector-name">
          {el.name}
        </span>
        <span className="text-muted-foreground ml-auto shrink-0 capitalize" data-testid="inspector-kind">
          {el.kind}
        </span>
      </p>
      {el.path && el.path !== el.name ? (
        <p className="text-muted-foreground truncate" title={el.path} data-testid="inspector-path">
          {el.path}
        </p>
      ) : null}
      {specs?.kind === "text" ? (
        <Spec specs={specs} />
      ) : (
        <>
          {spec ? (
            <p className="text-muted-foreground" data-testid="inspector-spec">
              {spec}
            </p>
          ) : null}
          {fill && el.kind !== "image" ? <ColorRow hex={fill.hex} name={fill.name} /> : null}
        </>
      )}
      {parent ? (
        <p className="text-muted-foreground" data-testid="inspector-parent">
          Parent {parent}
        </p>
      ) : null}
    </>
  );
}

/**
 * Inspector (SPEC §1, §6.1): pinned at the top of the side panel. Shows the hovered design element's specs, or in the
 * colour picker the pixel colour and, on the build shot, the expected design colour with a ΔE match mark.
 */
export function InspectorCard({
  hit,
  picker,
  measurement,
  samplerError,
}: {
  hit: InspectHit | null;
  picker: boolean;
  measurement: Measurement | null;
  samplerError: boolean;
}) {
  const specs = hit?.specs ?? null;
  const expected = hit?.target === "build" && specs?.kind === "text" ? specs : null;
  const deltaE = expected?.color && hit?.pixel ? hexDeltaE(hit.pixel, expected.color) : null;

  return (
    <section aria-label="Inspector" className="flex flex-col gap-2 border-b px-4 py-3 text-xs" data-testid="inspector">
      <div className="flex items-center gap-2">
        <h2 className="text-muted-foreground font-medium tracking-wide uppercase">Inspector</h2>
        {picker ? <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-700">Colour picker</span> : null}
        {specs ? (
          <span className="ml-auto">
            <CopyButton value={plainSpecLine(specs)} label="spec line" swatch={specs.kind === "text" ? specs.color : null} />
          </span>
        ) : null}
      </div>
      {!hit ? (
        <p className="text-muted-foreground">
          {picker
            ? "Hover an image to see its colour. Click copies the hex; Shift+click copies the spec line."
            : "Hover the design to inspect. Hold Alt to measure. Press I to pick colours."}
        </p>
      ) : (
        <>
          {picker && samplerError ? (
            <p role="status" className="rounded bg-amber-50 px-2 py-1 text-amber-900">
              Can&apos;t read pixels from this image. Element colours still work on the design.
            </p>
          ) : null}
          {picker && hit.pixel ? <ColorRow hex={hit.pixel} name={null} label={hit.target === "build" ? "Build" : "Pixel"} /> : null}
          {hit.el && !(picker && hit.target === "build") ? (
            <TreeElement el={hit.el} specs={specs} />
          ) : hit.target === "build" ? (
            hit.frame === null ? (
              <p className="text-muted-foreground">The build shot&apos;s shape differs from the design. Align it in Overlay to compare colours.</p>
            ) : expected ? (
              <>
                <p className="truncate font-medium" title={expected.name} data-testid="inspector-name">
                  {expected.name}
                </p>
                {expected.color ? <ColorRow hex={expected.color} name={expected.colorName} label="Design" /> : null}
                {deltaE !== null ? (
                  <p
                    data-testid="inspector-match"
                    data-match={isColorMatch(deltaE) ? "match" : "mismatch"}
                    className={isColorMatch(deltaE) ? "flex items-center gap-1 text-emerald-700" : "flex items-center gap-1 text-red-700"}
                  >
                    {isColorMatch(deltaE) ? <CheckIcon className="size-3.5" /> : <XIcon className="size-3.5" />}
                    {isColorMatch(deltaE) ? "Match" : "Mismatch"} · ΔE {deltaE.toFixed(1)}
                  </p>
                ) : null}
                <p className="text-muted-foreground">{fontLine(expected.font)}</p>
              </>
            ) : (
              <p className="text-muted-foreground">No design text here to compare with.</p>
            )
          ) : specs ? (
            <>
              <p className="flex items-center gap-2">
                <span className="truncate font-medium" title={specs.name} data-testid="inspector-name">
                  {specs.name}
                </span>
                <span className="text-muted-foreground shrink-0">{specs.kind === "text" ? "Text" : "Layer"}</span>
              </p>
              <Spec specs={specs} />
              <span className="sr-only">{specLine(specs)}</span>
            </>
          ) : picker ? null : (
            <p className="text-muted-foreground">No annotated element here.</p>
          )}
          {measurement ? (
            <p className="text-muted-foreground flex flex-wrap gap-x-3 tabular-nums" data-testid="inspector-edges">
              <span className="text-foreground">To frame edges</span>
              {SIDES.map((s) => (
                <span key={s}>
                  {SIDE_ARROW[s]} {formatPx(measurement.frame[s])}
                </span>
              ))}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}


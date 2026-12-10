"use client";

import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { TriangleAlertIcon, XIcon } from "lucide-react";
import { SEVERITIES, type IssueTarget, type IssueType, type Severity } from "@shared/constants";
import { nodeById, type DesignNode } from "@shared/design-tree";
import { customElement, elementFromNode, expectedFromElement, specText, type IssueElement } from "@shared/element";
import { specLine, type AnnotatedElement, type ExpectedSpecs } from "@shared/expected-specs";
import { Segmented } from "@/components/app/segmented";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import type { ElementSuggestion } from "@/lib/issues/rules";
import { elementNameSchema, issueBodySchema } from "@/lib/issues/schemas";
import type { IssueGeometry } from "@/lib/issues/types";
import { ElementBreadcrumb } from "./element-breadcrumb";
import { ElementCombobox } from "./element-combobox";
import { FeatureSelect, type FeatureChoice } from "./feature-select";
import { TypeChips } from "./issue-type";
import { geometryStyle } from "./issue-marker";
import { SEVERITY_HELP } from "./issue-styles";

export interface DraftValues {
  elementName: string;
  body: string;
  severity: Severity;
  /** Optional issue type (SPEC §6.2). */
  type: IssueType | null;
  /** "Expected": the annotated element under the click point, or the picked suggestion's. */
  expectedSpecs: ExpectedSpecs | null;
  /** Feature under the click point (smallest box), or the one picked (SPEC §6.2). */
  featureId: string | null;
  /** B16: the design node the comment is about (null: none / no tree; `custom` after ×). */
  element: IssueElement | null;
}

export const EMPTY_DRAFT: DraftValues = {
  elementName: "",
  body: "",
  severity: "P2",
  type: null,
  expectedSpecs: null,
  featureId: null,
  element: null,
};

/** The Element name a node pre-fills (the field takes 60 characters). */
export const prefillName = (e: IssueElement | null) => (e && e.source !== "custom" ? e.name.slice(0, 60) : "");

/** Something was typed (a name pre-filled from the picked node doesn't count). */
export function isDirty(v: DraftValues): boolean {
  const name = v.elementName.trim();
  return (name !== "" && name !== prefillName(v.element).trim()) || v.body.trim() !== "";
}

/** What the draft knows about targeting (B16): the tree, a drawn box's alternatives, and a build shot's mapping. */
export interface DraftTargeting {
  nodes: readonly DesignNode[] | null;
  /** Other nodes a drawn box could mean (indexes). */
  alternatives: readonly number[];
  /** A build shot that can't be mapped to the design (no element). */
  unmapped: boolean;
}

const NO_TARGETING: DraftTargeting = { nodes: null, alternatives: [], unmapped: false };

/** Popover anchored to an issue's pin point or box, inside the image (so it follows scrolling). */
export function AnchoredPopover({ geometry, children }: { geometry: IssueGeometry; children: React.ReactNode }) {
  return (
    <Popover open>
      <PopoverAnchor asChild>
        <div aria-hidden className="pointer-events-none absolute" style={geometryStyle(geometry)} />
      </PopoverAnchor>
      {children}
    </Popover>
  );
}

/**
 * New comment (SPEC §6.2): Element (with suggestions), Expected, What's wrong, Severity, Type. Save with the button
 * or Cmd/Ctrl+Enter; Esc cancels (asks first when text was typed).
 */
export function DraftPopover({
  geometry,
  target,
  suggestions,
  resolveSpecs,
  initial,
  features,
  targeting = NO_TARGETING,
  onChange,
  onSave,
  onCancel,
}: {
  geometry: IssueGeometry;
  target: IssueTarget;
  suggestions: readonly ElementSuggestion[];
  /** Specs of a picked suggestion's element. */
  resolveSpecs: (el: AnnotatedElement) => ExpectedSpecs | null;
  initial: DraftValues;
  /** Features the issue can be linked to (empty: no picker). */
  features: readonly FeatureChoice[];
  targeting?: DraftTargeting;
  /** Reports the typed values (for the discard check). */
  onChange: (values: DraftValues) => void;
  onSave: (values: DraftValues) => void;
  onCancel: () => void;
}) {
  const ids = { element: useId(), body: useId(), error: useId() };
  const [values, setValues] = useState(initial);
  const [error, setError] = useState<{ field: "element" | "body"; message: string } | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const elementRef = useRef<HTMLInputElement>(null);

  const update = (change: Partial<DraftValues>) => {
    const next = { ...values, ...change };
    setValues(next);
    setError(null);
    onChange(next);
  };

  const { nodes } = targeting;
  /** Retargets to a tree node (breadcrumb, alternatives, a picked suggestion); a typed name is kept. */
  const retarget = (index: number) => {
    if (!nodes) return;
    const element = elementFromNode(nodes, index, "picker", values.element?.approx ?? false);
    const untouched = values.elementName.trim() === "" || values.elementName === prefillName(values.element);
    update({ element, expectedSpecs: expectedFromElement(element), elementName: untouched ? prefillName(element) : values.elementName });
  };
  const nodeElement = values.element && values.element.source !== "custom" ? values.element : null;
  const spec = nodeElement ? specText(nodeElement) : null;

  const save = (e?: FormEvent) => {
    e?.preventDefault();
    const element = elementNameSchema.safeParse(values.elementName);
    if (!element.success) {
      setError({ field: "element", message: element.error.issues[0]?.message ?? "Name the element" });
      elementRef.current?.focus();
      return;
    }
    const body = issueBodySchema.safeParse(values.body);
    if (!body.success) {
      setError({ field: "body", message: body.error.issues[0]?.message ?? "Describe what's wrong" });
      bodyRef.current?.focus();
      return;
    }
    const picked = values.element?.source === "custom" ? customElement(element.data) : values.element;
    onSave({ ...values, element: picked, elementName: element.data, body: body.data });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      save();
    }
  };

  return (
    <AnchoredPopover geometry={geometry}>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={geometry.w === null ? 18 : 8}
        collisionPadding={12}
        className="w-80"
        aria-label="New comment"
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => {
          e.preventDefault();
          // Esc in an open suggestion list only closes the list (the combobox handles it).
          if (e.target instanceof Element && e.target.getAttribute("aria-expanded") === "true") return;
          onCancel();
        }}
      >
        <form onSubmit={save} onKeyDown={onKeyDown} className="flex flex-col gap-3" noValidate>
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">New comment</p>
            <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-600">
              On {target === "design" ? "Design" : "Build"}
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={ids.element}>Element</Label>
            <ElementCombobox
              id={ids.element}
              inputRef={elementRef}
              value={values.elementName}
              onChange={(elementName) => update({ elementName })}
              onPick={(s) => {
                const picked = s.element ? resolveSpecs(s.element) : null;
                const node = nodes && picked ? nodeById(nodes, picked.nodeId) : null;
                if (node && nodes) {
                  const element = elementFromNode(nodes, node.index, "picker");
                  update({ element, expectedSpecs: expectedFromElement(element), elementName: s.label });
                } else if (picked) update({ elementName: s.label, expectedSpecs: picked });
              }}
              suggestions={suggestions}
              onDone={() => bodyRef.current?.focus()}
              autoFocus
              invalid={error?.field === "element"}
            />
            {nodeElement ? (
              <div className="flex flex-col gap-0.5" data-testid="draft-element">
                <div className="flex items-start gap-1">
                  <div className="min-w-0 flex-1">
                    <ElementBreadcrumb element={nodeElement} nodes={nodes} onPick={retarget} />
                  </div>
                  <button
                    type="button"
                    aria-label="Not this element"
                    title="Not this element (keep the typed name only)"
                    className="rounded p-0.5 hover:bg-neutral-100"
                    onClick={() => update({ element: customElement(values.elementName || nodeElement.name), expectedSpecs: null })}
                  >
                    <XIcon className="size-3" />
                  </button>
                </div>
                {spec ? (
                  <p className="text-muted-foreground text-xs" data-testid="draft-element-spec">
                    <span className="font-medium text-neutral-700">From Figma:</span> {spec}
                  </p>
                ) : null}
                {nodeElement.approx ? (
                  <p role="note" className="flex items-center gap-1 text-[11px] text-amber-900" data-testid="draft-approx">
                    <TriangleAlertIcon className="size-3 shrink-0" aria-hidden />
                    Approximate — Align the screenshot for precise targeting
                  </p>
                ) : null}
              </div>
            ) : targeting.unmapped && target === "build" ? (
              <p role="note" className="flex items-center gap-1 text-[11px] text-amber-900" data-testid="draft-unmapped">
                <TriangleAlertIcon className="size-3 shrink-0" aria-hidden />
                Align the screenshot for precise targeting
              </p>
            ) : null}
            {nodes && targeting.alternatives.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1 text-[11px]" data-testid="draft-alternatives">
                <span className="text-muted-foreground">Or:</span>
                {targeting.alternatives
                  .filter((i) => nodes[i] && nodes[i]!.nodeId !== nodeElement?.nodeId)
                  .map((i) => (
                    <button
                      key={i}
                      type="button"
                      className="rounded border px-1 py-px hover:bg-neutral-100"
                      title={nodes[i]!.path.join(" › ")}
                      onClick={() => retarget(i)}
                    >
                      {nodes[i]!.name}
                    </button>
                  ))}
              </div>
            ) : null}
            {values.expectedSpecs && !nodeElement ? (
              <p className="text-muted-foreground flex items-start gap-1 text-xs" data-testid="draft-expected">
                <span className="min-w-0 flex-1">
                  <span className="font-medium text-neutral-700">Expected:</span> {specLine(values.expectedSpecs)}
                </span>
                <button
                  type="button"
                  aria-label="Remove expected specs"
                  className="rounded p-0.5 hover:bg-neutral-100"
                  onClick={() => update({ expectedSpecs: null })}
                >
                  <XIcon className="size-3" />
                </button>
              </p>
            ) : null}
          </div>
          <FeatureSelect value={values.featureId} choices={features} onChange={(featureId) => update({ featureId })} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={ids.body}>What&apos;s wrong</Label>
            <Textarea
              id={ids.body}
              ref={bodyRef}
              rows={3}
              maxLength={2000}
              placeholder="e.g. Price should be Charcoal #3D3935, not black"
              value={values.body}
              onChange={(e) => update({ body: e.target.value })}
              aria-invalid={error?.field === "body" ? true : undefined}
              className="max-h-48 min-h-18 resize-y"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Segmented
              label="Severity"
              value={values.severity}
              onChange={(severity) => update({ severity })}
              options={SEVERITIES.map((s) => ({ value: s, label: s }))}
            />
            <p className="text-muted-foreground text-[11px] leading-snug">{SEVERITY_HELP}</p>
          </div>
          <TypeChips value={values.type} onChange={(type) => update({ type })} />
          {error ? (
            <p id={ids.error} role="alert" className="text-destructive text-xs">
              {error.message}
            </p>
          ) : null}
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Save <kbd className="ml-1 font-sans text-[10px] opacity-70">⌘↵</kbd>
            </Button>
          </div>
        </form>
      </PopoverContent>
    </AnchoredPopover>
  );
}

"use client";

import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { SEVERITIES, type IssueTarget, type IssueType, type Severity } from "@shared/constants";
import type { DesignNode } from "@shared/design-tree";
import { expectedSuggestion, type IssueElement } from "@shared/element";
import type { AnnotatedElement, ExpectedSpecs } from "@shared/expected-specs";
import { detectIssueType } from "@shared/issue-type-detect";
import { Segmented } from "@/components/app/segmented";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import type { ElementSuggestion } from "@/lib/issues/rules";
import { issueBodySchema } from "@/lib/issues/schemas";
import type { IssueGeometry } from "@/lib/issues/types";
import { FeatureSelect, type FeatureChoice } from "./feature-select";
import { AlternativeNodes, ElementChip, ExpectedChip, FeatureSuggestion, TypeDetectChip, nodeElement } from "./issue-form";
import { geometryStyle } from "./issue-marker";
import { SEVERITY_HELP } from "./issue-styles";

export interface DraftValues {
  /** The description (SPEC §6.2 "Describe the issue"). */
  body: string;
  severity: Severity;
  /** Optional issue type: detected from the description while `typeAuto`, else picked. */
  type: IssueType | null;
  /** B17: the type follows the description until the reviewer picks or clears one. */
  typeAuto: boolean;
  /** B16: the design node the comment is about (null: none / no tree; `custom` = a typed name). */
  element: IssueElement | null;
  /** The name shown without a node element: the annotation under the click (no tree) or a typed one. */
  elementName: string;
  /** B17: Expected attached by a click on its suggestion (null = not attached). */
  expectedSpecs: ExpectedSpecs | null;
  /** B17: the annotation-based Expected suggestion (no tree); a node element suggests its own. */
  annotationExpected: ExpectedSpecs | null;
  /** B17: the feature linked by a click (null = none). */
  featureId: string | null;
}

export const EMPTY_DRAFT: DraftValues = {
  body: "",
  severity: "P2",
  type: null,
  typeAuto: true,
  element: null,
  elementName: "",
  expectedSpecs: null,
  annotationExpected: null,
  featureId: null,
};

/** Something was typed or chosen that a cancel would lose. */
export function isDirty(v: DraftValues): boolean {
  return v.body.trim() !== "" || v.expectedSpecs !== null || v.featureId !== null || v.element?.source === "custom";
}

/** The Expected the draft offers: the node element's (by kind), else the annotation under the click. */
export function draftExpectedSuggestion(v: Pick<DraftValues, "element" | "annotationExpected">): ExpectedSpecs | null {
  if (v.element?.nodeId) return expectedSuggestion(v.element);
  return v.element?.source === "custom" ? null : v.annotationExpected;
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
 * New comment (SPEC §6.2, B17): element chip, one description field, optional Expected and Feature chips, Severity
 * and a detected Type. Save with the button or Cmd/Ctrl+Enter; Esc cancels (asks first when something was typed).
 */
export function DraftPopover({
  geometry,
  target,
  suggestions,
  resolveSpecs,
  initial,
  features,
  suggestFeature,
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
  /** The feature suggested for an element (its centre, else the click point). */
  suggestFeature: (element: IssueElement | null) => string | null;
  targeting?: DraftTargeting;
  /** Reports the values (for the discard check). */
  onChange: (values: DraftValues) => void;
  onSave: (values: DraftValues) => void;
  onCancel: () => void;
}) {
  const ids = { body: useId(), error: useId() };
  const [values, setValues] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const update = (change: Partial<DraftValues>) => {
    const next = { ...values, ...change };
    if (change.body !== undefined && next.typeAuto) next.type = detectIssueType(next.body);
    setValues(next);
    setError(null);
    onChange(next);
  };

  const { nodes } = targeting;
  /** Retargets to a tree node (breadcrumb, alternatives, a picked suggestion); an attached Expected goes. */
  const retarget = (index: number) => {
    if (!nodes) return;
    update({ element: nodeElement(nodes, index, values.element), elementName: "", expectedSpecs: null });
  };
  const expected = draftExpectedSuggestion(values);
  const featureId = suggestFeature(values.element);
  const featureName = featureId && featureId !== values.featureId ? (features.find((f) => f.id === featureId)?.name ?? null) : null;

  const save = (e?: FormEvent) => {
    e?.preventDefault();
    const body = issueBodySchema.safeParse(values.body);
    if (!body.success) {
      setError(body.error.issues[0]?.message ?? "Describe the issue");
      bodyRef.current?.focus();
      return;
    }
    onSave({ ...values, body: body.data });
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
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          bodyRef.current?.focus();
        }}
        onEscapeKeyDown={(e) => {
          e.preventDefault();
          // Esc in an open suggestion list only closes the list (the combobox handles it).
          if (e.target instanceof Element && e.target.getAttribute("aria-expanded") === "true") return;
          onCancel();
        }}
      >
        <form onSubmit={save} onKeyDown={onKeyDown} className="flex flex-col gap-2.5" noValidate>
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">New comment</p>
            <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-600">
              On {target === "design" ? "Design" : "Build"}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <ElementChip
              element={values.element}
              name={values.elementName}
              nodes={nodes}
              suggestions={suggestions}
              resolveSpecs={resolveSpecs}
              unmapped={targeting.unmapped && target === "build"}
              onRetarget={retarget}
              onPick={(pick) => {
                // A name from the annotation list keeps its annotation Expected suggestion.
                const s = pick.element === null && pick.name ? suggestions.find((x) => x.label === pick.name) : undefined;
                update({
                  element: pick.element,
                  elementName: pick.name,
                  expectedSpecs: null,
                  ...(s?.element ? { annotationExpected: resolveSpecs(s.element) } : pick.name === "" ? { annotationExpected: null } : {}),
                });
              }}
            />
            <AlternativeNodes nodes={nodes} alternatives={targeting.alternatives} current={values.element?.nodeId ?? null} onPick={retarget} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={ids.body}>Describe the issue</Label>
            <Textarea
              id={ids.body}
              ref={bodyRef}
              rows={3}
              maxLength={2000}
              placeholder="e.g. Price should be Charcoal #3D3935, not black"
              value={values.body}
              onChange={(e) => update({ body: e.target.value })}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? ids.error : undefined}
              className="max-h-48 min-h-18 resize-y"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <ExpectedChip
              attached={values.expectedSpecs}
              suggestion={expected}
              onAttach={() => update({ expectedSpecs: expected })}
              onRemove={() => update({ expectedSpecs: null })}
            />
            {featureName && featureId ? <FeatureSuggestion name={featureName} onLink={() => update({ featureId })} /> : null}
            <FeatureSelect value={values.featureId} choices={features} onChange={(id) => update({ featureId: id })} />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-end gap-2">
              <Segmented
                label="Severity"
                value={values.severity}
                onChange={(severity) => update({ severity })}
                options={SEVERITIES.map((s) => ({ value: s, label: s }))}
              />
              <TypeDetectChip value={values.type} auto={values.typeAuto} onChange={(type) => update({ type, typeAuto: false })} />
            </div>
            <p className="text-muted-foreground text-[11px] leading-snug">{SEVERITY_HELP}</p>
          </div>
          {error ? (
            <p id={ids.error} role="alert" className="text-destructive text-xs">
              {error}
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

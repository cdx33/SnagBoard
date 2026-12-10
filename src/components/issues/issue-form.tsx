"use client";

import { cn } from "cn";
import { useId, useRef, useState } from "react";
import { CheckIcon, PencilLineIcon, PlusIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { ISSUE_TYPE_LABEL, LIMITS, type IssueType } from "@shared/constants";
import { nodeById, type DesignNode } from "@shared/design-tree";
import { customElement, elementFromNode, type IssueElement } from "@shared/element";
import { specLine, type AnnotatedElement, type ExpectedSpecs } from "@shared/expected-specs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ElementSuggestion } from "@/lib/issues/rules";
import { elementNameSchema } from "@/lib/issues/schemas";
import { ElementBreadcrumb } from "./element-breadcrumb";
import { ElementCombobox } from "./element-combobox";
import { TypeChips } from "./issue-type";

/**
 * B17 comment form pieces (SPEC §6.2), shared by the new-comment draft and the thread's Edit: the element chip, the
 * Expected suggestion / attached chip, the detected-type chip and the "auto — please confirm" chip.
 */

/** What a pick in the element chip produces: a tree node, a typed name, or nothing. */
export type ElementPick = { element: IssueElement | null; name: string };

const CHIP = "inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs ring-1";

/**
 * Element chip: the targeted node as a breadcrumb (levels retarget it), or a name (annotation / typed);
 * **Custom…** types a name (with the annotation suggestions), ✕ clears it.
 */
export function ElementChip({
  element,
  name,
  nodes,
  suggestions,
  resolveSpecs,
  unmapped = false,
  onPick,
  onRetarget,
  testId = "draft-element",
}: {
  element: IssueElement | null;
  /** The name shown when there is no node element (annotation under the click, or typed). */
  name: string;
  nodes: readonly DesignNode[] | null;
  suggestions: readonly ElementSuggestion[];
  resolveSpecs?: (el: AnnotatedElement) => ExpectedSpecs | null;
  /** A build shot that can't be mapped to the design. */
  unmapped?: boolean;
  onPick: (pick: ElementPick) => void;
  onRetarget: (index: number) => void;
  testId?: string;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  /** The combobox calls `onDone` right after a pick; the pick already decided. */
  const pickedRef = useRef(false);
  const [custom, setCustom] = useState<{ text: string; error: string | null } | null>(null);
  const node = element && element.source !== "custom" && element.nodeId ? element : null;
  const label = node ? null : element?.name ?? (name.trim() || null);

  const commit = (text: string) => {
    const parsed = elementNameSchema.safeParse(text);
    if (!parsed.success) {
      setCustom({ text, error: parsed.error.issues[0]?.message ?? "Name the element" });
      inputRef.current?.focus();
      return;
    }
    onPick({ element: customElement(parsed.data), name: parsed.data });
    setCustom(null);
  };

  const pickSuggestion = (s: ElementSuggestion) => {
    pickedRef.current = true;
    const picked = s.element && resolveSpecs ? resolveSpecs(s.element) : null;
    const hit = nodes && picked ? nodeById(nodes, picked.nodeId) : null;
    if (hit && nodes) onRetarget(hit.index);
    else onPick({ element: null, name: s.label });
    setCustom(null);
  };

  if (custom) {
    return (
      <div className="flex flex-col gap-1" data-testid={`${testId}-custom`}>
        <label htmlFor={id} className="text-muted-foreground text-[11px] font-medium">
          Element name
        </label>
        <div className="flex items-start gap-1">
          <div className="min-w-0 flex-1">
            <ElementCombobox
              id={id}
              inputRef={inputRef}
              value={custom.text}
              onChange={(text) => setCustom({ text, error: null })}
              onPick={pickSuggestion}
              suggestions={suggestions}
              onDone={() => {
                // A picked suggestion already decided; Enter on typed text commits it.
                if (pickedRef.current) {
                  pickedRef.current = false;
                  return;
                }
                commit(inputRef.current?.value ?? custom.text);
              }}
              autoFocus
              invalid={custom.error !== null}
            />
          </div>
          <button type="button" aria-label="Use this name" className="rounded p-1.5 hover:bg-neutral-100" onClick={() => commit(custom.text)}>
            <CheckIcon className="size-3.5" />
          </button>
          <button type="button" aria-label="Cancel custom name" className="rounded p-1.5 hover:bg-neutral-100" onClick={() => setCustom(null)}>
            <XIcon className="size-3.5" />
          </button>
        </div>
        {custom.error ? (
          <p role="alert" className="text-destructive text-[11px]">
            {custom.error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-0.5" data-testid={testId} data-element-source={element?.source ?? (label ? "name" : "none")}>
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">
          {node ? (
            <ElementBreadcrumb element={node} nodes={nodes} onPick={onRetarget} />
          ) : label ? (
            <p className="text-xs leading-5" data-testid={`${testId}-name`}>
              <span className="text-muted-foreground">Element:</span> <span className="font-medium">{label}</span>
            </p>
          ) : (
            <p className="text-muted-foreground text-xs leading-5">No element — the first words of the description name it.</p>
          )}
        </div>
        <button
          type="button"
          className="text-muted-foreground inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[11px] hover:bg-neutral-100 hover:text-neutral-900"
          title="Type the element's name instead"
          onClick={() => setCustom({ text: label ?? node?.name.slice(0, LIMITS.elementName.max) ?? "", error: null })}
        >
          <PencilLineIcon className="size-3" aria-hidden /> Custom…
        </button>
        {node || label ? (
          <button
            type="button"
            aria-label="Clear the element"
            title="No element"
            className="shrink-0 rounded p-0.5 hover:bg-neutral-100"
            onClick={() => onPick({ element: null, name: "" })}
          >
            <XIcon className="size-3" />
          </button>
        ) : null}
      </div>
      {node?.approx ? (
        <p role="note" className="flex items-center gap-1 text-[11px] text-amber-900" data-testid="draft-approx">
          <TriangleAlertIcon className="size-3 shrink-0" aria-hidden />
          Approximate — Align the screenshot for precise targeting
        </p>
      ) : !node && unmapped ? (
        <p role="note" className="flex items-center gap-1 text-[11px] text-amber-900" data-testid="draft-unmapped">
          <TriangleAlertIcon className="size-3 shrink-0" aria-hidden />
          Align the screenshot for precise targeting
        </p>
      ) : null}
    </div>
  );
}

/** "Or:" — other nodes a drawn box could mean (B16). */
export function AlternativeNodes({
  nodes,
  alternatives,
  current,
  onPick,
}: {
  nodes: readonly DesignNode[] | null;
  alternatives: readonly number[];
  current: string | null;
  onPick: (index: number) => void;
}) {
  const list = nodes ? alternatives.filter((i) => nodes[i] && nodes[i]!.nodeId !== current) : [];
  if (!nodes || list.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1 text-[11px]" data-testid="draft-alternatives">
      <span className="text-muted-foreground">Or:</span>
      {list.map((i) => (
        <button key={i} type="button" className="rounded border px-1 py-px hover:bg-neutral-100" title={nodes[i]!.path.join(" › ")} onClick={() => onPick(i)}>
          {nodes[i]!.name}
        </button>
      ))}
    </div>
  );
}

/**
 * Expected (SPEC §6.2, B17): never attached by itself. "+ Expected: …" attaches the suggestion; an attached one is a
 * solid chip with ✕. Nothing without a suggestion or an attachment.
 */
export function ExpectedChip({
  attached,
  suggestion,
  onAttach,
  onRemove,
  disabled = false,
  testId = "draft-expected",
}: {
  attached: ExpectedSpecs | null;
  suggestion: ExpectedSpecs | null;
  onAttach: () => void;
  onRemove: () => void;
  disabled?: boolean;
  testId?: string;
}) {
  if (attached) {
    return (
      <p className={cn(CHIP, "bg-emerald-50 text-emerald-950 ring-emerald-300")} data-testid={testId}>
        <span className="min-w-0 break-words">
          <span className="font-medium">Expected:</span> {specLine(attached)}
        </span>
        {disabled ? null : (
          <button type="button" aria-label="Remove expected specs" className="shrink-0 rounded-full p-0.5 hover:bg-emerald-100" onClick={onRemove}>
            <XIcon className="size-3" />
          </button>
        )}
      </p>
    );
  }
  if (!suggestion || disabled) return null;
  return (
    <button
      type="button"
      className={cn(CHIP, "border-dashed bg-white text-left text-neutral-700 ring-neutral-300 hover:bg-neutral-50")}
      onClick={onAttach}
      title="Attach these design values (from Figma) to the issue"
      data-testid={`${testId}-suggestion`}
    >
      <PlusIcon className="size-3 shrink-0" aria-hidden />
      <span className="min-w-0 break-words">
        Expected: <span className="font-medium">{specLine(suggestion)}</span>
      </span>
    </button>
  );
}

/** "+ GWP?" — the feature under the element; one click links it (SPEC §6.2, B17). */
export function FeatureSuggestion({ name, onLink }: { name: string; onLink: () => void }) {
  return (
    <button
      type="button"
      className={cn(CHIP, "border-dashed bg-white text-teal-900 ring-teal-300 hover:bg-teal-50")}
      onClick={onLink}
      title={`Link this issue to ${name}`}
      data-testid="draft-feature-suggestion"
    >
      <PlusIcon className="size-3" aria-hidden /> {name}?
    </button>
  );
}

/**
 * Type (SPEC §6.2, B17): detected from the description as a faint chip ("Colour · auto"); click to pick another or
 * clear it.
 */
export function TypeDetectChip({
  value,
  auto,
  onChange,
}: {
  value: IssueType | null;
  auto: boolean;
  onChange: (type: IssueType | null) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          CHIP,
          value
            ? auto
              ? "bg-sky-50/60 text-sky-900/80 ring-sky-200"
              : "bg-sky-50 font-medium text-sky-900 ring-sky-300"
            : "text-muted-foreground bg-white ring-neutral-200 hover:bg-neutral-50",
        )}
        aria-label={value ? `Type: ${ISSUE_TYPE_LABEL[value]}${auto ? " (detected)" : ""}. Change type` : "Add a type"}
        data-testid="draft-type"
        data-type={value ?? undefined}
        data-auto={value && auto ? "true" : undefined}
      >
        {value ? (
          <>
            {ISSUE_TYPE_LABEL[value]}
            {auto ? <span className="opacity-70">· auto</span> : null}
          </>
        ) : (
          "+ Type"
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-2">
        <TypeChips
          label="Type"
          value={value}
          onChange={(t) => {
            onChange(t);
            setOpen(false);
          }}
        />
        <p className="text-muted-foreground mt-1.5 text-[11px]">Click the chosen type again to clear it.</p>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Auto data (SPEC §6.2, B17): an Expected or feature link that was attached automatically before B17, shown dashed
 * "auto — please confirm" with ✓ (keep) and ✕ (remove).
 */
export function AutoDataChip({
  label,
  value,
  onConfirm,
  onRemove,
  readOnly,
  testId,
}: {
  label: string;
  value: string;
  onConfirm: () => void;
  onRemove: () => void;
  readOnly: boolean;
  testId: string;
}) {
  return (
    <div className="flex items-start gap-1 rounded-md border border-dashed border-amber-400 bg-amber-50/40 px-2 py-1 text-xs" data-testid={testId}>
      <span className="min-w-0 flex-1 break-words">
        <span className="font-medium">{label}:</span> {value}{" "}
        <span className="text-[11px] whitespace-nowrap text-amber-900">· auto — please confirm</span>
      </span>
      {readOnly ? null : (
        <>
          <button type="button" aria-label={`Keep ${label}`} title="Keep it (confirm)" className="rounded p-0.5 hover:bg-amber-100" onClick={onConfirm}>
            <CheckIcon className="size-3.5" />
          </button>
          <button type="button" aria-label={`Remove ${label}`} title="Remove it" className="rounded p-0.5 hover:bg-amber-100" onClick={onRemove}>
            <XIcon className="size-3.5" />
          </button>
        </>
      )}
    </div>
  );
}

/** Retarget helper: the element for a tree node index (the approx flag carries over). */
export function nodeElement(nodes: readonly DesignNode[], index: number, previous: IssueElement | null): IssueElement {
  return elementFromNode(nodes, index, "picker", previous?.approx ?? false);
}

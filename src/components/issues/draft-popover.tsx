"use client";

import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { SEVERITIES, type IssueTarget, type Severity } from "@shared/constants";
import { Segmented } from "@/components/app/segmented";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import type { ElementSuggestion } from "@/lib/issues/rules";
import { elementNameSchema, issueBodySchema } from "@/lib/issues/schemas";
import type { IssueGeometry } from "@/lib/issues/types";
import { ElementCombobox } from "./element-combobox";
import { geometryStyle } from "./issue-marker";
import { SEVERITY_HELP } from "./issue-styles";

export interface DraftValues {
  elementName: string;
  body: string;
  severity: Severity;
}

export const EMPTY_DRAFT: DraftValues = { elementName: "", body: "", severity: "P2" };

export function isDirty(v: DraftValues): boolean {
  return v.elementName.trim() !== "" || v.body.trim() !== "";
}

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
 * New comment (SPEC §6.2): Element (with suggestions), What's wrong, Severity. Save with the button
 * or Cmd/Ctrl+Enter; Esc cancels (asks first when text was typed).
 */
export function DraftPopover({
  geometry,
  target,
  suggestions,
  initial,
  onChange,
  onSave,
  onCancel,
}: {
  geometry: IssueGeometry;
  target: IssueTarget;
  suggestions: readonly ElementSuggestion[];
  initial: DraftValues;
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
    onSave({ elementName: element.data, body: body.data, severity: values.severity });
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
              suggestions={suggestions}
              onDone={() => bodyRef.current?.focus()}
              autoFocus
              invalid={error?.field === "element"}
            />
          </div>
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

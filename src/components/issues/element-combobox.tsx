"use client";

import { cn } from "cn";
import { useId, useMemo, useState, type KeyboardEvent, type RefObject } from "react";
import { Input } from "@/components/ui/input";
import { filterSuggestions, type ElementSuggestion } from "@/lib/issues/rules";

/**
 * Element name with suggestions from the annotations (SPEC §6.2). Free text is allowed; ↑/↓ + Enter
 * picks a suggestion, Enter without one moves on to the next field.
 */
export function ElementCombobox({
  id,
  value,
  onChange,
  suggestions,
  onDone,
  onPick,
  autoFocus,
  invalid,
  inputRef,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  suggestions: readonly ElementSuggestion[];
  /** Enter on the field (or picking a suggestion): move focus on. */
  onDone: () => void;
  /** A suggestion was picked (not just typed). */
  onPick?: (s: ElementSuggestion) => void;
  autoFocus?: boolean;
  invalid?: boolean;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const options = useMemo(() => filterSuggestions(suggestions, value), [suggestions, value]);
  const shown = open && options.length > 0;

  const pick = (s: ElementSuggestion) => {
    onChange(s.label);
    onPick?.(s);
    setOpen(false);
    setActive(-1);
    onDone();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (options.length === 0) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((a) => (a + step + options.length) % options.length);
      return;
    }
    if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      const s = shown && active >= 0 ? options[active] : undefined;
      if (s) pick(s);
      else {
        setOpen(false);
        onDone();
      }
      return;
    }
    if (e.key === "Escape" && shown) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      setActive(-1);
    }
  };

  return (
    <div className="relative">
      <Input
        id={id}
        ref={inputRef}
        role="combobox"
        aria-expanded={shown}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        aria-invalid={invalid ? true : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        maxLength={60}
        placeholder="e.g. Price, Add to bag button"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {shown ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Suggestions"
          className="absolute inset-x-0 top-full z-10 mt-1 max-h-56 overflow-y-auto rounded-md border bg-white p-1 shadow-md"
        >
          {options.map((s, i) => (
            <li
              key={s.label}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(s)}
              onMouseEnter={() => setActive(i)}
              className={cn("flex cursor-pointer items-baseline gap-2 rounded px-2 py-1 text-sm", i === active && "bg-indigo-50")}
            >
              <span className="truncate font-medium">{s.label}</span>
              {s.hint ? <span className="text-muted-foreground truncate text-xs">“{s.hint}”</span> : null}
              {s.near ? <span className="ml-auto shrink-0 text-[10px] font-medium tracking-wide text-indigo-700 uppercase">here</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

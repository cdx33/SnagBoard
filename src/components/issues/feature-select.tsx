"use client";

import { ChevronDownIcon, XIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** A feature an issue can be linked to; `onScreen` ones are listed first (SPEC §6.2). */
export type FeatureChoice = { id: string; name: string; onScreen: boolean };

const NONE = "";

/** "Feature: GWP ×" on the issue form and thread: click to pick another, × removes it. */
export function FeatureSelect({
  value,
  choices,
  onChange,
  disabled = false,
}: {
  value: string | null;
  choices: readonly FeatureChoice[];
  onChange: (featureId: string | null) => void;
  disabled?: boolean;
}) {
  const current = choices.find((c) => c.id === value) ?? null;
  if (choices.length === 0 && !current) return null;
  const here = choices.filter((c) => c.onScreen);
  const other = choices.filter((c) => !c.onScreen);
  return (
    <div className="flex items-center gap-1 text-xs" data-testid="issue-feature">
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          disabled={disabled}
          className="flex max-w-full min-w-0 items-center gap-1 rounded-full border border-teal-300 bg-teal-50 px-2 py-0.5 text-teal-900 hover:bg-teal-100 disabled:opacity-60 data-[empty=true]:border-dashed data-[empty=true]:border-neutral-300 data-[empty=true]:bg-white data-[empty=true]:text-neutral-600"
          data-empty={current ? undefined : true}
          aria-label={current ? `Feature: ${current.name}. Change feature` : "Link a feature"}
        >
          <span className="truncate">{current ? <>Feature: <span className="font-medium">{current.name}</span></> : "+ Feature"}</span>
          <ChevronDownIcon className="size-3 shrink-0 opacity-60" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60 max-h-72">
          <DropdownMenuRadioGroup value={value ?? NONE} onValueChange={(v) => onChange(v === NONE ? null : v)}>
            {here.length > 0 ? <DropdownMenuLabel className="text-xs">On this screen</DropdownMenuLabel> : null}
            {here.map((c) => (
              <DropdownMenuRadioItem key={c.id} value={c.id}>
                {c.name}
              </DropdownMenuRadioItem>
            ))}
            {here.length > 0 && other.length > 0 ? <DropdownMenuSeparator /> : null}
            {other.length > 0 ? <DropdownMenuLabel className="text-xs">{here.length > 0 ? "Other features" : "Features"}</DropdownMenuLabel> : null}
            {other.map((c) => (
              <DropdownMenuRadioItem key={c.id} value={c.id}>
                {c.name}
              </DropdownMenuRadioItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuRadioItem value={NONE}>No feature</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {current && !disabled ? (
        <button type="button" aria-label="Remove feature" className="rounded p-0.5 hover:bg-neutral-100" onClick={() => onChange(null)}>
          <XIcon className="size-3" />
        </button>
      ) : null}
    </div>
  );
}

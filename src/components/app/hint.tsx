"use client";

import type { ReactElement } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Tooltip "Name · key" for an icon button (SPEC §6.1: every icon button says its name and shortcut). */
export function Hint({ label, keys, side, children }: { label: string; keys?: string; side?: "top" | "bottom" | "left" | "right"; children: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side}>
        {label}
        {keys ? (
          <>
            {" · "}
            <kbd className="font-sans font-semibold">{keys}</kbd>
          </>
        ) : null}
      </TooltipContent>
    </Tooltip>
  );
}

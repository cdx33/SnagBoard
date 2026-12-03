"use client";

import { useCallback, useRef, useState } from "react";
import { useDisplayName } from "@/hooks/use-display-name";

/**
 * Runs an action that needs the reviewer's name (comments, replies): asks once with `NameGate`,
 * then continues (SPEC §6.2 "First time: ask for it before saving").
 */
export function useNameRequired() {
  const [name] = useDisplayName();
  const [open, setOpen] = useState(false);
  const waiting = useRef<((name: string) => void) | null>(null);

  const withName = useCallback(
    (action: (name: string) => void) => {
      if (name) {
        action(name);
        return;
      }
      waiting.current = action;
      setOpen(true);
    },
    [name],
  );

  const gate = {
    open,
    onOpenChange: setOpen,
    onDone: (saved: string) => {
      const action = waiting.current;
      waiting.current = null;
      action?.(saved);
    },
  };
  return { name, withName, gate };
}

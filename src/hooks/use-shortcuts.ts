"use client";

import { useEffect, useRef } from "react";

/** True when focus is in a text field (typing). Thread shortcuts use this: they also work inside the thread popover. */
export function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']") !== null;
}

/** True when keyboard shortcuts must not fire: typing in a field, or focus inside a dialog/menu. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true']")) return true;
  return target.closest("[role='dialog'], [role='menu'], [role='listbox'], [role='alertdialog']") !== null;
}

/**
 * Single-key shortcuts (SPEC §6.2: never while typing). Keys are `KeyboardEvent.key` values
 * (e.g. "ArrowRight", "r", "?", "+"). Ignored with Ctrl/Cmd/Alt held.
 */
export function useShortcuts(handlers: Record<string, () => void>, enabled = true): void {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (isTypingTarget(e.target)) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const fn = ref.current[key] ?? ref.current[e.key];
      if (!fn) return;
      e.preventDefault();
      fn();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

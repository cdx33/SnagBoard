"use client";

import { useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Small colour square for toasts and the Inspector. */
export function Swatch({ hex, className = "size-4" }: { hex: string; className?: string }) {
  return <span aria-hidden className={`inline-block shrink-0 rounded-sm ring-1 ring-black/15 ${className}`} style={{ background: hex }} />;
}

function ManualCopy({ id, value }: { id: string | number; value: string }) {
  const input = useRef<HTMLInputElement>(null);
  const copy = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(value);
      ok = true;
    } catch {
      input.current?.select();
      ok = document.execCommand?.("copy") ?? false;
    }
    if (ok) {
      toast.dismiss(id);
      toast.success(`Copied ${value}`);
    } else {
      input.current?.select();
    }
  };
  return (
    <div role="status" className="flex w-[356px] flex-col gap-2 rounded-lg border bg-white p-3 text-sm shadow-lg" data-testid="manual-copy">
      <p>Couldn&apos;t copy automatically. Select it, or try the button:</p>
      <div className="flex gap-2">
        <input
          ref={input}
          readOnly
          value={value}
          aria-label="Value to copy"
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded border px-2 py-1 font-mono text-xs"
        />
        <Button size="sm" onClick={() => void copy()}>
          Copy
        </Button>
      </div>
    </div>
  );
}

/**
 * Copies a value from the colour picker / Inspector (SPEC §6.1) and always confirms it: "Copied #542338 (Cherry Cocoa)"
 * with a swatch. If the clipboard refuses, the toast shows the value with a manual Copy button.
 */
export async function copyWithToast(value: string, opts: { label?: string; swatch?: string | null } = {}): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    toast(`Copied ${opts.label ?? value}`, { icon: opts.swatch ? <Swatch hex={opts.swatch} /> : undefined });
    return true;
  } catch {
    toast.custom((id) => <ManualCopy id={id} value={value} />, { duration: 20_000 });
    return false;
  }
}

"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { cn } from "cn";

const PendingContext = createContext<{ pending: boolean; setPending: (p: boolean) => void }>({
  pending: false,
  setPending: () => {},
});

/** Lets the filter bar dim the issue list while the filtered page loads (dashboard filters live in the URL). */
export function PendingRegion({ children, className }: { children: ReactNode; className?: string }) {
  const [pending, setPending] = useState(false);
  return <PendingContext.Provider value={{ pending, setPending }}>{<div className={className}>{children}</div>}</PendingContext.Provider>;
}

/** Content that fades while a filter change loads. */
export function PendingContent({ children }: { children: ReactNode }) {
  const { pending } = useContext(PendingContext);
  return (
    <div aria-busy={pending || undefined} className={cn("transition-opacity", pending && "pointer-events-none opacity-50")}>
      {children}
    </div>
  );
}

/** Reports a transition's pending state to the surrounding region. */
export function useReportPending(pending: boolean): void {
  const { setPending } = useContext(PendingContext);
  useEffect(() => {
    setPending(pending);
  }, [pending, setPending]);
}

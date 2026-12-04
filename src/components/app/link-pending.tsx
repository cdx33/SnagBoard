"use client";

import { Loader2Icon } from "lucide-react";
import { useLinkStatus } from "next/link";
import type { ReactNode } from "react";

/**
 * Put inside a `<Link>`: shows a small spinner while that navigation is loading (server-rendered
 * pages have no `loading.tsx`, so the first paint is always the real page — SPEC §6).
 */
export function LinkPending({ children = null }: { children?: ReactNode }) {
  const { pending } = useLinkStatus();
  return pending ? <Loader2Icon className="animate-spin" aria-label="Loading" /> : children;
}

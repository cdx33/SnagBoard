"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { POLL_INTERVAL_MS } from "@shared/constants";
import { getJson } from "@/lib/api-client";

/**
 * Everyone sees the same state (SPEC §1): every 10 s while visible (and on focus) checks the project's
 * revision — one small query, usually a 304 — and re-renders the page from the server only when it changed.
 */
export function AutoRefresh({ slug, revision }: { slug: string; revision: string }) {
  const router = useRouter();
  const seen = useRef(revision);
  useEffect(() => {
    seen.current = revision;
  }, [revision]);
  useEffect(() => {
    let busy = false;
    const check = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      try {
        const { revision: now } = await getJson<{ revision: string }>(`/api/p/${slug}/revision`);
        if (now !== seen.current) {
          seen.current = now;
          router.refresh();
        }
      } catch {
        // Offline or a hiccup: try again on the next tick.
      } finally {
        busy = false;
      }
    };
    const timer = window.setInterval(() => void check(), POLL_INTERVAL_MS);
    const onVisible = () => void check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [router, slug]);
  return null;
}

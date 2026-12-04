"use client";

import { CheckCheckIcon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { UNDO_TOAST_MS } from "@shared/constants";
import { Button } from "@/components/ui/button";
import { postJson } from "@/lib/api-client";
import { plural } from "@/lib/format";

type Decision = "accept" | "reject";

/**
 * Team only (SPEC §2 "accept/reject Claude suggestions in bulk"): accept or reject every suggestion
 * on one screen, with an Undo toast (8 s).
 */
export function BulkSuggestionButtons({ slug, screenKey, count }: { slug: string; screenKey: string; count: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState<Decision | null>(null);
  const url = (d: Decision) => `/api/p/${slug}/s/${screenKey}/${d}-suggestions`;

  const undo = async (d: Decision, numbers: number[]) => {
    try {
      await postJson(url(d), { undo: numbers });
      toast.success("Undone");
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't undo. Try again.");
    } finally {
      router.refresh();
    }
  };

  const run = async (d: Decision) => {
    setBusy(d);
    try {
      const res = await postJson<{ accepted?: number[]; rejected?: number[] }>(url(d), {});
      const numbers = (d === "accept" ? res.accepted : res.rejected) ?? [];
      toast.success(`${d === "accept" ? "Accepted" : "Rejected"} ${plural(numbers.length, "suggestion")}`, {
        duration: UNDO_TOAST_MS,
        action: numbers.length > 0 ? { label: "Undo", onClick: () => void undo(d, numbers) } : undefined,
      });
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't do that. Try again.");
    } finally {
      setBusy(null);
      router.refresh();
    }
  };

  return (
    <span className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" onClick={() => void run("accept")} disabled={busy !== null}>
        <CheckCheckIcon /> Accept all on this screen ({count})
      </Button>
      <Button variant="outline" size="sm" onClick={() => void run("reject")} disabled={busy !== null}>
        <XIcon /> Reject all
      </Button>
    </span>
  );
}

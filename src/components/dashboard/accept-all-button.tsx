"use client";

import { CheckCheckIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { postJson } from "@/lib/api-client";

/** Team only: accepts every suggestion on one screen (SPEC §9 "accept/reject Claude suggestions in bulk"). */
export function AcceptAllButton({ slug, screenKey, count }: { slug: string; screenKey: string; count: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const res = await postJson<{ accepted: number[] }>(`/api/p/${slug}/s/${screenKey}/accept-suggestions`, {});
      toast.success(`Accepted ${res.accepted.length} ${res.accepted.length === 1 ? "suggestion" : "suggestions"}`);
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't accept them. Try again.");
    } finally {
      setBusy(false);
      router.refresh();
    }
  };
  return (
    <Button variant="outline" size="sm" onClick={() => void run()} disabled={busy}>
      <CheckCheckIcon /> Accept all on this screen ({count})
    </Button>
  );
}

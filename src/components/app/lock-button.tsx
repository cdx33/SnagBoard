"use client";

import { LockIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { postJson } from "@/lib/api-client";

export function LockButton() {
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={async () => {
        try {
          await postJson("/api/auth/lock");
          router.refresh();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Could not lock.");
        }
      }}
    >
      <LockIcon /> Lock
    </Button>
  );
}

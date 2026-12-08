"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postJson } from "@/lib/api-client";

/** Team passcode form; `onUnlocked` runs after the cookie is set (the page is refreshed either way). */
export function UnlockForm({ onUnlocked }: { onUnlocked?: () => void } = {}) {
  const router = useRouter();
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      await postJson("/api/auth/unlock", { passcode });
      setPasscode("");
      router.refresh();
      onUnlocked?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unlock. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2">
      <Label htmlFor="passcode">Team passcode</Label>
      <div className="flex gap-2">
        <Input
          id="passcode"
          type="password"
          autoComplete="current-password"
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "passcode-error" : undefined}
          required
        />
        <Button type="submit" disabled={pending || passcode.length === 0}>
          {pending ? "Unlocking…" : "Unlock"}
        </Button>
      </div>
      {error ? (
        <p id="passcode-error" role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
    </form>
  );
}

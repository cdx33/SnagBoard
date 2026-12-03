"use client";

import { useState, type FormEvent } from "react";
import { displayNameSchema } from "@shared/display-name";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDisplayName } from "@/hooks/use-display-name";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the saved name (e.g. to continue saving a comment). */
  onDone?: (name: string) => void;
};

/** Asks for the display name once; remembered on this browser. */
export function NameGate({ open, onOpenChange, onDone }: Props) {
  const [current, setName] = useDisplayName();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        {/* mount only while open, so the field starts fresh each time */}
        {open ? (
          <NameForm
            initial={current ?? ""}
            onSubmit={(name) => {
              setName(name);
              onOpenChange(false);
              onDone?.(name);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function NameForm({ initial, onSubmit }: { initial: string; onSubmit: (name: string) => void }) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const result = displayNameSchema.safeParse(value);
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? "Enter your name");
      return;
    }
    onSubmit(result.data);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>What&apos;s your name?</DialogTitle>
        <DialogDescription>It&apos;s shown next to your comments. You only need to do this once.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-2">
        <Label htmlFor="display-name">Name</Label>
        <Input
          id="display-name"
          autoFocus
          autoComplete="name"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "display-name-error" : undefined}
          maxLength={60}
        />
        {error ? (
          <p id="display-name-error" role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
      </div>
      <DialogFooter>
        <Button type="submit">Save name</Button>
      </DialogFooter>
    </form>
  );
}

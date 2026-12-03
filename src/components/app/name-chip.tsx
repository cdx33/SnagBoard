"use client";

import { UserIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useDisplayName } from "@/hooks/use-display-name";
import { NameGate } from "./name-gate";

/** Shows the display name in the top bar; click to set or change it. */
export function NameChip() {
  const [name] = useDisplayName();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <UserIcon /> {name ?? "Set your name"}
      </Button>
      <NameGate open={open} onOpenChange={setOpen} />
    </>
  );
}

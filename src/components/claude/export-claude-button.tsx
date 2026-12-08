"use client";

import { PackageIcon } from "lucide-react";
import { useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { ExportClaudeDialog } from "./export-claude-dialog";

type DialogProps = Omit<ComponentProps<typeof ExportClaudeDialog>, "open" | "onOpenChange">;

/** "Export for Claude" button + its dialog (dashboard header, issue list, Outputs). */
export function ExportClaudeButton({
  variant = "outline",
  label = "Export for Claude",
  testId,
  ...props
}: DialogProps & { variant?: ComponentProps<typeof Button>["variant"]; label?: string; testId?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} size="sm" onClick={() => setOpen(true)} data-testid={testId}>
        <PackageIcon /> {label}
      </Button>
      {open ? <ExportClaudeDialog open={open} onOpenChange={setOpen} {...props} /> : null}
    </>
  );
}

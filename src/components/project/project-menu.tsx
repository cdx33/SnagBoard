"use client";

import { CopyIcon, MoreHorizontalIcon } from "lucide-react";
import { useState } from "react";
import { DuplicateDialog } from "@/components/projects/duplicate-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** The dashboard's ⋯ menu (team only): project-level actions. */
export function ProjectMenu({ project }: { project: { id: string; name: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon-sm" aria-label="Project actions">
            <MoreHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onSelect={() => setOpen(true)}>
            <CopyIcon /> Duplicate project…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DuplicateDialog open={open} onClose={() => setOpen(false)} source={project} />
    </>
  );
}

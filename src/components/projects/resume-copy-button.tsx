"use client";

import { useState } from "react";
import { DuplicateDialog, type ResumeCopy } from "@/components/projects/duplicate-dialog";
import { Button } from "@/components/ui/button";

/** On an unfinished copy's own page: carries on copying its files. */
export function ResumeCopyButton({ project }: { project: ResumeCopy }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Resume copying</Button>
      <DuplicateDialog open={open} onClose={() => setOpen(false)} source={{ id: project.projectId, name: project.name }} resume={project} />
    </>
  );
}

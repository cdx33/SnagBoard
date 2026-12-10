"use client";

import { CopyIcon, DownloadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/clipboard";

/** Copy / Download for `snagboard.mdc` (SPEC §9.5). */
export function CursorRulesActions({ slug, text }: { slug: string; text: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => void copyText(text, "Cursor rules copied", "Couldn't copy. Use Download instead.")} data-testid="cursor-rules-copy">
        <CopyIcon /> Copy
      </Button>
      <Button asChild variant="outline">
        <a href={`/api/p/${slug}/cursor-rules.mdc`} download="snagboard.mdc" data-testid="cursor-rules-download">
          <DownloadIcon /> Download snagboard.mdc
        </a>
      </Button>
    </div>
  );
}

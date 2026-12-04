"use client";

import { CopyIcon, DownloadIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { PasteJiraKeysDialog } from "@/components/outputs/paste-jira-keys-dialog";
import { PasteSuggestionsDialog } from "@/components/outputs/paste-suggestions-dialog";
import { Button } from "@/components/ui/button";
import { dashboardHref, type DashboardFilters } from "@/lib/dashboard/filters";
import { exportLinks } from "@/lib/exports/links";

async function copy(path: string) {
  try {
    await navigator.clipboard.writeText(`${window.location.origin}${path}`);
    toast.success("Link copied");
  } catch {
    toast.error("Couldn't copy. Use the download button instead.");
  }
}

/** The Outputs buttons (SPEC §8/§9): exports with the current filters, copy-link, paste suggestions, paste Jira keys. */
export function OutputsActions({
  slug,
  filters,
  isTeam,
  readOnly = false,
}: {
  slug: string;
  filters: DashboardFilters;
  isTeam: boolean;
  /** Archived project: exports only, no pasting. */
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [jiraOpen, setJiraOpen] = useState(false);

  return (
    <>
      <ul aria-label="Exports" className="grid gap-2 sm:grid-cols-2">
        {exportLinks(slug, filters).map((e) => (
          <li key={e.id} className="flex items-center gap-2 rounded-lg border p-2.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{e.label}</p>
              <p className="text-muted-foreground truncate text-xs">{e.hint}</p>
            </div>
            <Button asChild variant="outline" size="sm">
              <a href={e.path} download={e.filename} data-testid={`export-${e.id}`}>
                <DownloadIcon /> Download
              </a>
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label={`Copy link: ${e.label}`} onClick={() => void copy(e.path)}>
              <CopyIcon />
            </Button>
          </li>
        ))}
      </ul>
      {readOnly ? null : (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setSuggestOpen(true)}>
            Paste Claude suggestions
          </Button>
          {isTeam ? (
            <Button variant="outline" onClick={() => setJiraOpen(true)}>
              Paste Jira keys
            </Button>
          ) : null}
        </div>
      )}
      <PasteSuggestionsDialog
        open={suggestOpen}
        onOpenChange={setSuggestOpen}
        slug={slug}
        onAdded={(count) => {
          toast.success(`Added ${count} ${count === 1 ? "suggestion" : "suggestions"}`, {
            action: { label: "Review them", onClick: () => router.push(dashboardHref(slug, { status: "suggested" })) },
          });
          router.refresh();
        }}
      />
      {isTeam ? (
        <PasteJiraKeysDialog
          open={jiraOpen}
          onOpenChange={setJiraOpen}
          slug={slug}
          onDone={(count) => {
            toast.success(`Set ${count} Jira ${count === 1 ? "key" : "keys"}`);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

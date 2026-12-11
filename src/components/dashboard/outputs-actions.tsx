"use client";

import { CopyIcon, DownloadIcon, SendIcon, SparklesIcon, WrenchIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ExportClaudeButton } from "@/components/claude/export-claude-button";
import { useJourneyActions } from "@/components/journey/journey-actions";
import { PasteFromClaudeDialog } from "@/components/outputs/paste-from-claude-dialog";
import { SendDialog } from "@/components/send/send-dialog";
import { Button } from "@/components/ui/button";
import type { Platform } from "@shared/constants";
import { PlatformsDialog } from "./platforms-dialog";
import { VennStoreDialog } from "./venn-store-dialog";
import type { DashboardFilters } from "@/lib/dashboard/filters";
import { exportLinks } from "@/lib/exports/links";
import { copyText } from "@/lib/clipboard";

function copy(path: string) {
  void copyText(`${window.location.origin}${path}`, "Link copied", "Couldn't copy. Use the download button instead.");
}

/** The Outputs buttons (SPEC §8/§9): Send to…, Export for Claude, exports with the current filters, copy-link, Paste from Claude. */
export function OutputsActions({
  slug,
  filters,
  isTeam,
  readOnly = false,
  project,
  claude,
}: {
  slug: string;
  filters: DashboardFilters;
  isTeam: boolean;
  /** For the team's Platforms and Venn store settings. */
  project: { id: string; version: number; platforms: Platform[]; vennStoreKey: string | null; vennCompareStores: string[] };
  /** Archived project: exports only, no pasting. */
  readOnly?: boolean;
  /** For the Export for Claude dialog. */
  claude: { round: number; categories: { key: string; name: string }[]; features: { key: string; name: string }[] };
}) {
  const router = useRouter();
  const { openClaudeSetup } = useJourneyActions();
  const [paste, setPaste] = useState<"any" | "jira" | null>(null);
  const [sendOpen, setSendOpen] = useState(false);
  const [platformsOpen, setPlatformsOpen] = useState(false);
  const [vennOpen, setVennOpen] = useState(false);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setSendOpen(true)} data-testid="send-filters">
          <SendIcon /> Send to…
        </Button>
        <ExportClaudeButton slug={slug} platforms={project.platforms} filters={filters} {...claude} testId="export-claude-outputs" />
        <Button variant="outline" onClick={openClaudeSetup} data-testid="setup-claude-outputs">
          <SparklesIcon /> Set up Claude project
        </Button>
        <Button asChild variant="outline">
          <Link href={`/p/${slug}/cursor-rules`} data-testid="cursor-rules-link">
            <WrenchIcon /> Cursor rules
          </Link>
        </Button>
        <span className="text-muted-foreground text-xs">A ready-made task with these issues, one ZIP for a Claude chat, or a Claude Project with the live hub.</span>
      </div>
      <SendDialog slug={slug} scope={{ kind: "filters", filters }} open={sendOpen} onOpenChange={setSendOpen} readOnly={readOnly} />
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
          <Button variant="outline" onClick={() => setPaste("any")}>
            Paste from Claude
          </Button>
          {isTeam ? (
            <Button variant="outline" onClick={() => setPaste("jira")}>
              Paste Jira keys
            </Button>
          ) : null}
          {isTeam ? (
            <Button variant="outline" onClick={() => setPlatformsOpen(true)}>
              Platforms
            </Button>
          ) : null}
          {isTeam ? (
            <Button variant="outline" onClick={() => setVennOpen(true)} data-testid="venn-store-button">
              Venn store{project.vennStoreKey ? `: ${project.vennStoreKey}` : ""}
            </Button>
          ) : null}
        </div>
      )}
      <PasteFromClaudeDialog
        open={paste !== null}
        onOpenChange={(o) => !o && setPaste(null)}
        hint={paste ?? "any"}
        slug={slug}
        isTeam={isTeam}
        onChanged={() => router.refresh()}
      />
      {isTeam ? (
        <PlatformsDialog projectId={project.id} version={project.version} platforms={project.platforms} open={platformsOpen} onOpenChange={setPlatformsOpen} />
      ) : null}
      {isTeam ? (
        <VennStoreDialog
          projectId={project.id}
          version={project.version}
          store={project.vennStoreKey}
          compareStores={project.vennCompareStores}
          open={vennOpen}
          onOpenChange={setVennOpen}
        />
      ) : null}
    </>
  );
}

"use client";

import { useState } from "react";
import useSWR from "swr";
import { ExternalLinkIcon } from "lucide-react";
import {
  figmaNodeUrl,
  groupBySource,
  SOURCE_TITLES,
  splitShared,
  type DesignContext,
  type DesignContextItem,
  type SharedNote,
} from "@shared/design-context";
import { getJson } from "@/lib/api-client";
import { plural } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Notes tab (SPEC §6.1): the screen's own design notes from Figma, grouped by source, each linked to its node; then
 * references to the project's shared component notes, which are listed once in a dialog.
 */
export function DesignNotes({
  slug,
  context,
  stateLabel,
  fileKey,
  loading,
}: {
  slug: string;
  context: DesignContext | null | undefined;
  stateLabel: string | null;
  fileKey: string;
  loading: boolean;
}) {
  const [allOpen, setAllOpen] = useState(false);
  const sharedReq = useSWR(`/api/p/${slug}/design-notes`, (url: string) => getJson<{ shared: SharedNote[] }>(url).then((r) => r.shared));
  if (loading && !context) return <p className="p-3 text-sm text-neutral-500">Loading design notes…</p>;
  const shared = sharedReq.data ?? [];
  const { own, refs } = splitShared(context, shared);
  const groups = groupBySource(own);
  const place = [context?.section ? `Section: ${context.section}` : null, context?.heading ? `Heading: ${context.heading}` : null, stateLabel ? `State: ${stateLabel}` : null].filter(Boolean);
  return (
    <div className="flex flex-col gap-4 p-3" data-testid="design-notes">
      {place.length ? <p className="text-xs text-neutral-500">{place.join(" · ")}</p> : null}
      {groups.length === 0 && refs.length === 0 ? (
        <p className="text-sm text-neutral-600">No design notes for this screen — re-make the package and use Refresh design data.</p>
      ) : (
        groups.map((g) => (
          <section key={g.source} className="flex flex-col gap-1.5" aria-label={SOURCE_TITLES[g.source]}>
            <h3 className="text-xs font-semibold tracking-wide text-neutral-600 uppercase">{SOURCE_TITLES[g.source]}</h3>
            <ul className="flex flex-col gap-2">
              {g.items.map((item, i) => (
                <li key={`${item.nodeId ?? "x"}-${i}`} className="rounded-md border bg-neutral-50 p-2 text-sm">
                  <p className="break-words whitespace-pre-line text-neutral-900">{item.text}</p>
                  <NoteMeta text={meta(item)} nodeId={item.nodeId} fileKey={fileKey} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      {refs.length ? (
        <section className="flex flex-col gap-1.5" aria-label="Shared component notes" data-testid="shared-refs">
          <h3 className="text-xs font-semibold tracking-wide text-neutral-600 uppercase">Shared component notes</h3>
          <ul className="flex flex-col gap-1 text-sm text-neutral-700">
            {refs.map((n) => (
              <li key={n.id}>
                <span className="font-medium">{n.componentName ?? n.id}</span>{" "}
                <span className="text-neutral-500">— shared by {plural(n.screenKeys.length, "screen")}</span>
              </li>
            ))}
          </ul>
          <Button variant="outline" size="sm" className="self-start" onClick={() => setAllOpen(true)}>
            See all shared notes ({shared.length})
          </Button>
        </section>
      ) : null}
      <Dialog open={allOpen} onOpenChange={setAllOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl" data-testid="shared-notes">
          <DialogHeader>
            <DialogTitle>Shared component notes</DialogTitle>
            <DialogDescription>Component descriptions that are the same on several screens, shown once.</DialogDescription>
          </DialogHeader>
          <ul className="flex flex-col gap-2">
            {shared.map((n) => (
              <li key={n.id} className="rounded-md border bg-neutral-50 p-2 text-sm">
                <p className="text-xs font-semibold text-neutral-700">
                  {n.id} · {n.componentName ?? "Component"} · {plural(n.screenKeys.length, "screen")}
                </p>
                <p className="mt-1 break-words whitespace-pre-line text-neutral-900">{n.text}</p>
                <NoteMeta text={null} nodeId={n.nodeId} fileKey={fileKey} />
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function NoteMeta({ text, nodeId, fileKey }: { text: string | null; nodeId: string | null; fileKey: string }) {
  if (!text && !nodeId) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-neutral-500">
      {text ? <span>{text}</span> : null}
      {nodeId ? (
        <a href={figmaNodeUrl(fileKey, nodeId)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-indigo-700 hover:underline">
          Open in Figma <ExternalLinkIcon className="size-3" aria-hidden />
        </a>
      ) : null}
    </div>
  );
}

/** Layer / component name, or author · date · Resolved for comments. */
function meta(item: DesignContextItem): string | null {
  if (item.source === "comment") return [item.author, item.createdAt?.slice(0, 10), item.resolved ? "Resolved" : null].filter(Boolean).join(" · ") || null;
  return item.nodeName ?? null;
}

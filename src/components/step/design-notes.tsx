"use client";

import { ExternalLinkIcon } from "lucide-react";
import { figmaNodeUrl, groupBySource, SOURCE_TITLES, type DesignContext, type DesignContextItem } from "@shared/design-context";

/** Notes tab (SPEC §6.1): the screen's design notes from Figma, grouped by source, each linked to its node. */
export function DesignNotes({
  context,
  stateLabel,
  fileKey,
  loading,
}: {
  context: DesignContext | null | undefined;
  stateLabel: string | null;
  fileKey: string;
  loading: boolean;
}) {
  if (loading && !context) return <p className="p-3 text-sm text-neutral-500">Loading design notes…</p>;
  const groups = groupBySource(context);
  const place = [context?.section ? `Section: ${context.section}` : null, context?.heading ? `Heading: ${context.heading}` : null, stateLabel ? `State: ${stateLabel}` : null].filter(Boolean);
  return (
    <div className="flex flex-col gap-4 p-3" data-testid="design-notes">
      {place.length ? <p className="text-xs text-neutral-500">{place.join(" · ")}</p> : null}
      {groups.length === 0 ? (
        <p className="text-sm text-neutral-600">No design notes for this screen — re-make the package and use Refresh design data.</p>
      ) : (
        groups.map((g) => (
          <section key={g.source} className="flex flex-col gap-1.5" aria-label={SOURCE_TITLES[g.source]}>
            <h3 className="text-xs font-semibold tracking-wide text-neutral-600 uppercase">{SOURCE_TITLES[g.source]}</h3>
            <ul className="flex flex-col gap-2">
              {g.items.map((item, i) => (
                <li key={`${item.nodeId ?? "x"}-${i}`} className="rounded-md border bg-neutral-50 p-2 text-sm">
                  <p className="break-words whitespace-pre-line text-neutral-900">{item.text}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-neutral-500">
                    {meta(item) ? <span>{meta(item)}</span> : null}
                    {item.nodeId ? (
                      <a
                        href={figmaNodeUrl(fileKey, item.nodeId)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-indigo-700 hover:underline"
                      >
                        Open in Figma <ExternalLinkIcon className="size-3" aria-hidden />
                      </a>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

/** Layer / component name, or author · date · Resolved for comments. */
function meta(item: DesignContextItem): string | null {
  if (item.source === "comment") return [item.author, item.createdAt?.slice(0, 10), item.resolved ? "Resolved" : null].filter(Boolean).join(" · ") || null;
  return item.nodeName ?? null;
}

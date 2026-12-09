"use client";

import { ActivityIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { EmptyState } from "@/components/app/empty-state";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ActivityGroup } from "@/lib/activity/group";
import { getJson } from "@/lib/api-client";
import { formatAgo, formatDateTime } from "@/lib/format";

function ActivityList({ groups }: { groups: readonly ActivityGroup[] }) {
  return (
    <ul className="flex flex-col divide-y">
      {groups.map((g) => {
        const line = (
          <>
            <span className="font-medium">{g.by ?? "Someone"}</span> {g.text}
          </>
        );
        return (
          <li key={g.key} className="flex items-baseline gap-3 py-1.5 text-sm">
            <span className="min-w-0 flex-1 truncate">
              {g.href ? (
                <Link
                  href={g.href}
                  className="underline-offset-2 hover:underline"
                >
                  {line}
                </Link>
              ) : (
                line
              )}
            </span>
            <time
              dateTime={g.at}
              title={formatDateTime(g.at)}
              className="text-muted-foreground shrink-0 text-xs tabular-nums"
            >
              {formatAgo(g.at)}
            </time>
          </li>
        );
      })}
    </ul>
  );
}

/** Dashboard "Recent activity" (SPEC §8 item 8): the last 20 events, grouped; "Show all" pages through the rest. */
export function ActivityCard({
  slug,
  groups,
}: {
  slug: string;
  groups: ActivityGroup[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <section
      aria-labelledby="activity-heading"
      data-testid="activity-card"
      className="flex flex-col gap-2 rounded-xl border bg-white p-5"
    >
      <div className="flex items-baseline gap-3">
        <h2 id="activity-heading" className="font-medium">
          Recent activity
        </h2>
        {groups.length > 0 ? (
          <Button
            variant="link"
            size="sm"
            className="ml-auto h-auto p-0"
            onClick={() => setOpen(true)}
          >
            Show all
          </Button>
        ) : null}
      </div>
      {groups.length === 0 ? (
        <EmptyState
          icon={ActivityIcon}
          text="Nothing yet. Reviews, issues, screenshots and rounds show up here as people work."
        />
      ) : (
        <ActivityList groups={groups} />
      )}
      {open ? (
        <AllActivityDialog slug={slug} onClose={() => setOpen(false)} />
      ) : null}
    </section>
  );
}

function AllActivityDialog({
  slug,
  onClose,
}: {
  slug: string;
  onClose: () => void;
}) {
  const [pages, setPages] = useState<ActivityGroup[][]>([]);
  const [next, setNext] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const load = async (before: string | null) => {
    setBusy(true);
    setError(false);
    try {
      const q = new URLSearchParams({ limit: "100" });
      if (before) q.set("before", before);
      const r = await getJson<{ groups: ActivityGroup[]; next: string | null }>(
        `/api/p/${slug}/activity?${q}`,
      );
      setPages((p) => [...p, r.groups]);
      setNext(r.next);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent
        className="max-h-[85dvh] overflow-y-auto sm:max-w-xl"
        onOpenAutoFocus={() => {
          if (next === undefined && !busy) void load(null);
        }}
      >
        <DialogHeader>
          <DialogTitle>All activity</DialogTitle>
          <DialogDescription>
            Everything that happened in this project, newest first.
          </DialogDescription>
        </DialogHeader>
        <ActivityList groups={pages.flat()} />
        {error ? (
          <p role="alert" className="text-sm">
            Couldn&apos;t load the activity.
          </p>
        ) : null}
        {next === undefined && !error ? (
          <p className="text-muted-foreground text-sm" role="status">
            Loading…
          </p>
        ) : next || error ? (
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            disabled={busy}
            onClick={() => void load(error ? (next ?? null) : next!)}
          >
            {error ? "Try again" : "Show older"}
          </Button>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

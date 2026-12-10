"use client";

import { FileArchiveIcon, InboxIcon, Loader2Icon, Trash2Icon, UploadIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";
import type { InboxInfo } from "@shared/inbox-schema";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { getJson, requestJson } from "@/lib/api-client";
import { formatBytes, formatDateTime, plural } from "@/lib/format";
import { downloadWithProgress, PackageReader } from "./package-reader";
import type { LoadedPackage, ResumeTarget } from "./types";

const MAX_ERRORS_SHOWN = 50;

type Busy = { label: string; progress: number | null };

export const DEMO_PACKAGE_URL = "/demo/sample.snagpkg.zip";

export function StepChoose({
  initialInbox,
  resume,
  demo = false,
  onLoaded,
}: {
  initialInbox: string | null;
  resume: ResumeTarget | null;
  /** `?demo=1` (Getting started guide): load the bundled sample package. */
  demo?: boolean;
  onLoaded: (pkg: LoadedPackage) => void;
}) {
  const [inbox, setInbox] = useState<InboxInfo[] | null>(null);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const [errors, setErrors] = useState<string[] | null>(null);
  const [toDelete, setToDelete] = useState<InboxInfo | null>(null);
  const [dragging, setDragging] = useState(false);
  const autoStarted = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const loadBuffer = useCallback(
    async (buffer: ArrayBuffer, fileName: string) => {
      setErrors(null);
      setBusy({ label: "Checking the package…", progress: null });
      const reader = new PackageReader();
      try {
        const { manifest, errors: problems } = await reader.load(buffer);
        if (!manifest || problems.length > 0) {
          reader.dispose();
          setErrors(problems.length > 0 ? problems : ["This package can't be read."]);
          return;
        }
        if (resume && manifest.packageId !== resume.packageId) {
          reader.dispose();
          setErrors([`This is a different package. Choose the package you used for “${resume.name}”.`]);
          return;
        }
        setBusy({ label: "Reading thumbnails…", progress: null });
        const thumbs: Record<string, string> = {};
        for (const s of manifest.screens) {
          const bytes = await reader.read(s.thumb.path);
          thumbs[s.key] = URL.createObjectURL(new Blob([bytes], { type: "image/webp" }));
        }
        onLoaded({ reader, manifest, fileName, thumbs });
      } catch (err) {
        reader.dispose();
        setErrors([err instanceof Error ? err.message : "This package can't be read."]);
      } finally {
        setBusy(null);
      }
    },
    [onLoaded, resume],
  );

  const chooseInbox = useCallback(
    async (info: InboxInfo) => {
      setErrors(null);
      setBusy({ label: `Downloading ${info.name}…`, progress: 0 });
      try {
        const buffer = await downloadWithProgress(info.url, (loaded, total) =>
          setBusy({
            label: `Downloading ${formatBytes(loaded)}${total ? ` of ${formatBytes(total)}` : ""}…`,
            progress: total ? Math.round((loaded / total) * 100) : null,
          }),
        );
        await loadBuffer(buffer, info.fileName);
      } catch (err) {
        setBusy(null);
        setErrors([err instanceof Error ? err.message : "Could not download the package. Try again."]);
      }
    },
    [loadBuffer],
  );

  const chooseDemo = useCallback(async () => {
    setErrors(null);
    setBusy({ label: "Downloading the demo package…", progress: null });
    try {
      await loadBuffer(await downloadWithProgress(DEMO_PACKAGE_URL, () => undefined), "sample.snagpkg.zip");
    } catch (err) {
      setBusy(null);
      setErrors([err instanceof Error ? err.message : "Could not download the demo package. Try again."]);
    }
  }, [loadBuffer]);

  useEffect(() => {
    if (!demo || resume || autoStarted.current) return;
    autoStarted.current = true;
    void chooseDemo();
  }, [demo, resume, chooseDemo]);

  // Load the inbox; `?inbox=<packageId>` (or a resume whose package is still there) starts that download once.
  useEffect(() => {
    let cancelled = false;
    getJson<{ packages: InboxInfo[] }>("/api/inbox")
      .then((r) => {
        if (cancelled) return;
        setInbox(r.packages);
        const wanted = initialInbox ?? resume?.packageId;
        const match = wanted ? r.packages.find((i) => i.packageId === wanted) : undefined;
        if (match && !autoStarted.current) {
          autoStarted.current = true;
          void chooseInbox(match);
        }
      })
      .catch((err: unknown) => !cancelled && setInboxError(err instanceof Error ? err.message : "Could not load the inbox."));
    return () => {
      cancelled = true;
    };
  }, [chooseInbox, initialInbox, resume]);

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    if (!file.name.endsWith(".zip")) {
      setErrors(["Choose a .snagpkg.zip file made by the packager."]);
      return;
    }
    await loadBuffer(await file.arrayBuffer(), file.name);
  }

  async function confirmDelete() {
    if (!toDelete) return;
    const target = toDelete;
    setToDelete(null);
    try {
      await requestJson("DELETE", `/api/inbox/${target.packageId}`);
      setInbox((list) => list?.filter((i) => i.packageId !== target.packageId) ?? null);
      toast.success(`Deleted “${target.name}” from the inbox`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete the package.");
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (!busy) void chooseFile(e.dataTransfer.files[0]);
  }

  return (
    <div className="flex flex-col gap-6">
      {resume ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
          <p className="font-medium">Continue importing “{resume.name}”</p>
          <p className="text-muted-foreground mt-1">
            Choose the same package again. Screens already uploaded are skipped.
          </p>
        </div>
      ) : null}

      <section aria-labelledby="inbox-heading" className="flex flex-col gap-2">
        <h2 id="inbox-heading" className="font-medium">
          Packages waiting to import
        </h2>
        {inboxError ? (
          <p className="text-destructive text-sm">{inboxError}</p>
        ) : inbox === null ? (
          <p className="text-muted-foreground flex items-center gap-2 text-sm">
            <Loader2Icon className="size-4 animate-spin" aria-hidden /> Loading…
          </p>
        ) : inbox.length === 0 ? (
          <p className="text-muted-foreground flex items-center gap-2 rounded-xl border border-dashed bg-white p-4 text-sm">
            <InboxIcon className="size-4" aria-hidden />
            Nothing waiting. Packages appear here when the packager publishes them — or drop a file below.
          </p>
        ) : (
          <ul className="divide-y rounded-xl border bg-white">
            {inbox.map((info) => (
              <li key={info.packageId} className="flex items-center gap-3 px-4 py-3">
                <FileArchiveIcon className="text-muted-foreground size-5 shrink-0" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium" title={info.name}>
                    {info.name}
                  </p>
                  <p className="text-muted-foreground text-sm">
                    {formatDateTime(info.createdAt)} · {plural(info.screens, "screen")} · {formatBytes(info.size)}
                  </p>
                </div>
                <Button size="sm" disabled={busy !== null} onClick={() => void chooseInbox(info)}>
                  Choose
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Delete ${info.name} from the inbox`}
                  disabled={busy !== null}
                  onClick={() => setToDelete(info)}
                >
                  <Trash2Icon />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="file-heading" className="flex flex-col gap-2">
        <h2 id="file-heading" className="font-medium">
          Or use a package file
        </h2>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex flex-col items-center gap-3 rounded-xl border-2 border-dashed bg-white p-8 text-center ${dragging ? "border-primary bg-indigo-50" : ""}`}
        >
          <UploadIcon className="text-muted-foreground size-6" aria-hidden />
          <p className="text-sm">Drop a .snagpkg.zip here</p>
          <input
            ref={fileInput}
            type="file"
            accept=".zip,application/zip"
            className="sr-only"
            aria-label="Package file"
            onChange={(e) => {
              void chooseFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => fileInput.current?.click()}>
            Choose file
          </Button>
          {resume ? null : (
            <button type="button" disabled={busy !== null} onClick={() => void chooseDemo()} className="text-xs text-indigo-700 underline-offset-2 hover:underline" data-testid="import-demo">
              No package yet? Try the small demo package
            </button>
          )}
        </div>
      </section>

      {busy ? (
        <div role="status" className="flex flex-col gap-2 rounded-xl border bg-white p-4">
          <p className="flex items-center gap-2 text-sm">
            <Loader2Icon className="size-4 animate-spin" aria-hidden /> {busy.label}
          </p>
          {busy.progress !== null ? <Progress value={busy.progress} aria-label="Download progress" /> : null}
        </div>
      ) : null}

      {errors ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm">
          <p className="font-medium text-red-900">This package can&apos;t be imported:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-red-900">
            {errors.slice(0, MAX_ERRORS_SHOWN).map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
          {errors.length > MAX_ERRORS_SHOWN ? (
            <p className="mt-2 text-red-900">…and {errors.length - MAX_ERRORS_SHOWN} more.</p>
          ) : null}
          <p className="text-muted-foreground mt-2">Make the package again with the packager, then choose it here.</p>
        </div>
      ) : null}

      <Dialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this package?</DialogTitle>
            <DialogDescription>
              “{toDelete?.name}” will be removed from the inbox. Projects already imported from it are not affected.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button variant="destructive" onClick={() => void confirmDelete()}>
              Delete package
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

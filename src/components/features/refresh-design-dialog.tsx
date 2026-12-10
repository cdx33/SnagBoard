"use client";

import { FileArchiveIcon, InboxIcon, Loader2Icon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { InboxInfo } from "@shared/inbox-schema";
import type { Manifest } from "@shared/package-schema";
import { downloadWithProgress, PackageReader } from "@/components/import/package-reader";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { getJson, postJson } from "@/lib/api-client";
import type { RefreshDesignBody } from "@/lib/features/schemas";
import { refreshFilePath } from "@/lib/import/schemas";
import { designContextFromAnnotations } from "@/lib/import/design-context";
import { withRetry } from "@/lib/retry";
import { uploadToStorage } from "@/lib/storage-upload";

type Loaded = { reader: PackageReader; manifest: Manifest; matching: Manifest["screens"] };
const CONCURRENCY = 4;

const typeOf = (path: string) => (path.endsWith(".png") ? "image/png" : path.endsWith(".json") ? "application/json" : "image/webp");

/**
 * Refresh design data (team, SPEC §10): a package of the same Figma file updates annotations (and, when ticked,
 * images) of screens whose key matches. Issues, build shots and reviews are not touched; detection re-runs.
 */
export function RefreshDesignDialog({
  open,
  onOpenChange,
  slug,
  projectId,
  figmaFileKey,
  screenKeys,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slug: string;
  projectId: string;
  figmaFileKey: string;
  screenKeys: readonly string[];
  onDone: () => void;
}) {
  const [inbox, setInbox] = useState<InboxInfo[] | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [images, setImages] = useState(false);
  const [busy, setBusy] = useState<{ label: string; progress: number | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    getJson<{ packages: InboxInfo[] }>("/api/inbox")
      .then((r) => live && setInbox(r.packages.filter((p) => p.figmaUrl.includes(`/${figmaFileKey}`))))
      .catch(() => live && setInbox([]));
    return () => {
      live = false;
    };
  }, [open, figmaFileKey]);

  const reset = () => {
    abort.current?.abort();
    loaded?.reader.dispose();
    setLoaded(null);
    setBusy(null);
    setError(null);
    setImages(false);
  };

  const load = async (buffer: ArrayBuffer) => {
    setError(null);
    setBusy({ label: "Checking the package…", progress: null });
    const reader = new PackageReader();
    try {
      const { manifest, errors } = await reader.load(buffer);
      if (!manifest || errors.length) throw new Error(errors[0] ?? "This package can't be read.");
      if (manifest.source.figmaFileKey !== figmaFileKey) throw new Error("This package is from a different Figma file. Use a package of the same file.");
      const keys = new Set(screenKeys);
      setLoaded({ reader, manifest, matching: manifest.screens.filter((s) => keys.has(s.key)) });
    } catch (err) {
      reader.dispose();
      setError(err instanceof Error ? err.message : "This package can't be read.");
    } finally {
      setBusy(null);
    }
  };

  const run = async () => {
    if (!loaded) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    const stamp = Date.now();
    const up = async (path: string) => {
      const bytes = await loaded.reader.read(path);
      const contentType = typeOf(path);
      return withRetry(
        () =>
          uploadToStorage({
            pathname: refreshFilePath(projectId, path, stamp),
            body: new Blob([bytes], { type: contentType }),
            contentType,
            clientPayload: { projectId },
            signal: ctrl.signal,
          }),
        ctrl.signal,
      );
    };
    const out: RefreshDesignBody["screens"] = [];
    let done = 0;
    setBusy({ label: "Uploading design data…", progress: 0 });
    try {
      const queue = [...loaded.matching];
      const worker = async () => {
        for (let s = queue.shift(); s; s = queue.shift()) {
          const [annotationsUrl, designContext] = await Promise.all([
            up(s.annotationsPath),
            loaded.reader.read(s.annotationsPath).then(designContextFromAnnotations),
          ]);
          const entry: RefreshDesignBody["screens"][number] = { key: s.key, annotationsUrl, designContext, imageHash: s.hash };
          if (images) {
            const [imageUrl, thumbUrl] = await Promise.all([up(s.image.path), up(s.thumb.path)]);
            entry.image = { url: imageUrl, width: s.image.width, height: s.image.height, scale: s.image.scale, frameW: s.frame.width, frameH: s.frame.height };
            entry.thumb = { url: thumbUrl, width: s.thumb.width, height: s.thumb.height };
          }
          out.push(entry);
          done++;
          setBusy({ label: `Uploading design data… ${done} / ${loaded.matching.length}`, progress: Math.round((done / loaded.matching.length) * 100) });
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
      setBusy({ label: "Detecting features…", progress: null });
      const res = await postJson<{ updated: number; summary: { features: number; screens: number } }>(`/api/p/${slug}/design-data`, { screens: out });
      toast.success(`Updated ${res.updated} screens`, { description: `Detected ${res.summary.features} features on ${res.summary.screens} screens.` });
      reset();
      onOpenChange(false);
      onDone();
    } catch (err) {
      if (ctrl.signal.aborted) return;
      setBusy(null);
      setError(err instanceof Error ? err.message : "Couldn't refresh. Try again.");
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Refresh design data</DialogTitle>
          <DialogDescription>
            Use a newer package of the same Figma file to update the design data (and with it feature detection). Issues, build
            shots and reviews stay as they are.
          </DialogDescription>
        </DialogHeader>
        {busy ? (
          <div className="flex flex-col gap-2" role="status">
            <p className="flex items-center gap-2 text-sm">
              <Loader2Icon className="size-4 animate-spin" /> {busy.label}
            </p>
            {busy.progress !== null ? <Progress value={busy.progress} /> : null}
          </div>
        ) : loaded ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm" data-testid="refresh-match">
              <strong>
                {loaded.matching.length} of {screenKeys.length}
              </strong>{" "}
              screens match this package.
              {loaded.matching.length === 0 ? " Nothing to update: the screens have different keys." : ""}
            </p>
            <label className="flex items-start gap-2 text-sm">
              <Checkbox checked={images} onCheckedChange={(v) => setImages(v === true)} className="mt-0.5" />
              <span>
                Also update images
                <span className="block text-xs text-neutral-500">Pins stay where they are, so only do this when the screens didn&apos;t move.</span>
              </span>
            </label>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {inbox && inbox.length > 0 ? (
              <ul className="flex flex-col gap-1">
                {inbox.map((p) => (
                  <li key={p.packageId}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded border px-2 py-1.5 text-left text-sm hover:bg-neutral-50"
                      onClick={async () => {
                        setBusy({ label: `Downloading ${p.name}…`, progress: 0 });
                        try {
                          await load(await downloadWithProgress(p.url, (l, t) => setBusy({ label: `Downloading ${p.name}…`, progress: t ? Math.round((l / t) * 100) : null })));
                        } catch (err) {
                          setBusy(null);
                          setError(err instanceof Error ? err.message : "Could not download the package.");
                        }
                      }}
                    >
                      <InboxIcon className="size-4 text-neutral-500" /> {p.name}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <input ref={file} type="file" accept=".zip" className="hidden" data-testid="refresh-file" onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) await load(await f.arrayBuffer());
            }} />
            <Button variant="outline" onClick={() => file.current?.click()} className="self-start">
              <FileArchiveIcon /> Choose a .snagpkg.zip
            </Button>
          </div>
        )}
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!loaded || loaded.matching.length === 0 || busy !== null} onClick={() => void run()}>
            Update {loaded ? loaded.matching.length : ""} screens
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

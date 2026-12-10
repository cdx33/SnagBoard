"use client";

import { createContext, useCallback, useContext, useMemo, useRef, type ReactNode } from "react";
import type { Manifest } from "@shared/package-schema";
import type { PreviewSource } from "@/components/images/hover-preview";
import type { LightboxImage, LightboxItem } from "@/components/images/types";
import type { LoadedPackage } from "./types";

/** Full screen images from the package ZIP for the Lightbox (SPEC §10, §11.1): read only when shown. */
interface WizardImages {
  image: (key: string, label: string) => LightboxImage | null;
  item: (key: string) => LightboxItem | null;
  /** Hover preview: the thumbnail (full images are read on demand only). */
  preview: (key: string) => PreviewSource | null;
}

const Ctx = createContext<WizardImages | null>(null);

const mime = (path: string) => (path.endsWith(".png") ? "image/png" : "image/webp");

export function WizardImagesProvider({ pkg, children }: { pkg: LoadedPackage; children: ReactNode }) {
  const loads = useRef(new Map<string, () => Promise<string>>());
  const byKey = useMemo(() => new Map(pkg.manifest.screens.map((s) => [s.key, s])), [pkg.manifest]);

  const image = useCallback(
    (key: string, label: string): LightboxImage | null => {
      const s = byKey.get(key);
      if (!s) return null;
      let load = loads.current.get(key);
      if (!load) {
        load = () => pkg.reader.read(s.image.path).then((buf) => URL.createObjectURL(new Blob([buf], { type: mime(s.image.path) })));
        loads.current.set(key, load);
      }
      return { load, width: s.image.width, height: s.image.height, label, alt: `${label}: ${s.displayName}` };
    },
    [byKey, pkg.reader],
  );

  const value = useMemo<WizardImages>(
    () => ({
      image,
      item: (key) => {
        const s = byKey.get(key);
        const im = image(key, "Design");
        return s && im ? { id: key, title: s.displayName, subtitle: s.stateLabel ? `State: ${s.stateLabel}` : undefined, modes: [{ label: "Design", panes: [im] }] } : null;
      },
      preview: (key) => {
        const s = byKey.get(key);
        const src = pkg.thumbs[key];
        return s && src ? { src, width: s.thumb.width, height: s.thumb.height, alt: s.displayName } : null;
      },
    }),
    [image, byKey, pkg.thumbs],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWizardImages(): WizardImages {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWizardImages outside WizardImagesProvider");
  return v;
}

/** Pair (phone vs full) as a Lightbox item: side by side, then each alone. */
export function pairItem(images: WizardImages, manifest: Manifest, group: { key: string; phoneKey: string; fullKey: string; similarity: number }): LightboxItem | null {
  const phone = images.image(group.phoneKey, "Phone");
  const full = images.image(group.fullKey, "Full");
  const name = manifest.screens.find((s) => s.key === group.fullKey)?.displayName ?? group.key;
  if (!phone || !full) return null;
  return {
    id: group.key,
    title: name,
    subtitle: `${Math.round(group.similarity * 100)}% similar`,
    modes: [
      { label: "Side by side", panes: [phone, full] },
      { label: "Phone", panes: [phone] },
      { label: "Full", panes: [full] },
    ],
  };
}

/** Identical copies side by side (first one is kept). */
export function copiesItem(images: WizardImages, manifest: Manifest, group: { key: string; screenKeys: string[] }): LightboxItem | null {
  const screens = group.screenKeys.map((k) => manifest.screens.find((s) => s.key === k)).filter((s) => s !== undefined).sort((a, b) => a.order - b.order);
  const panes = screens.map((s, i) => images.image(s.key, `${i === 0 ? "First" : `Copy ${i}`} · ${s.displayName}`)).filter((p): p is LightboxImage => p !== null);
  if (panes.length === 0) return null;
  return { id: group.key, title: screens[0]?.displayName ?? group.key, subtitle: "Identical copies", modes: [{ label: "Side by side", panes }] };
}

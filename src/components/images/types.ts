/** Lightbox data (SPEC §11.1). */

export interface LightboxImage {
  /** URL; or `load` for images that must be read first (the import wizard's ZIP). */
  src?: string;
  load?: () => Promise<string>;
  width: number;
  height: number;
  /** Pane caption ("Design", "iOS build", "Card"). */
  label: string;
  alt: string;
  /** Fit the whole image (cards) instead of the first viewport of long screens. */
  whole?: boolean;
}

/** One way of looking at an item: one image, or several side by side. */
export interface LightboxMode {
  label: string;
  panes: LightboxImage[];
}

export interface LightboxItem {
  id: string;
  title: string;
  subtitle?: string;
  /** "Open step" and the like: shown in the header; navigates. */
  href?: string;
  hrefLabel?: string;
  /** First = default. More than one shows a toggle (Side by side · Design · Build; Card · Screens). */
  modes: LightboxMode[];
}

/** Single image. */
export function single(image: LightboxImage): LightboxMode[] {
  return [{ label: image.label, panes: [image] }];
}

/** Design vs build (or Full vs Phone): side by side first, then each alone. Just the design without a build. */
export function compareModes(a: LightboxImage, b: LightboxImage | null | undefined): LightboxMode[] {
  if (!b) return single(a);
  return [
    { label: "Side by side", panes: [a, b] },
    { label: a.label, panes: [a] },
    { label: b.label, panes: [b] },
  ];
}

import { PLATFORM_LABEL, PLATFORMS, type Platform } from "@shared/constants";
import { compareModes, type LightboxImage, type LightboxItem } from "./types";

type Shot = { url: string; width: number; height: number } | null | undefined;

export interface ScreenImages {
  key: string;
  displayName: string;
  stateLabel?: string | null;
  imageUrl: string;
  imageW: number;
  imageH: number;
  buildShots?: Partial<Record<Platform, Shot>>;
}

export function designImage(s: Pick<ScreenImages, "displayName" | "imageUrl" | "imageW" | "imageH">): LightboxImage {
  return { src: s.imageUrl, width: s.imageW, height: s.imageH, label: "Design", alt: `Design of ${s.displayName}` };
}

/** The build shot of `platform`, else of the first platform that has one. */
export function buildImage(s: ScreenImages, platform?: Platform | null): LightboxImage | null {
  const order = platform ? [platform, ...PLATFORMS.filter((p) => p !== platform)] : [...PLATFORMS];
  for (const p of order) {
    const shot = s.buildShots?.[p];
    if (shot) return { src: shot.url, width: shot.width, height: shot.height, label: `${PLATFORM_LABEL[p]} build`, alt: `${PLATFORM_LABEL[p]} build shot of ${s.displayName}` };
  }
  return null;
}

/** A screen in the Lightbox: design, and design vs build when there is a build shot. */
export function screenItem(s: ScreenImages, opts: { href?: string; hrefLabel?: string; platform?: Platform | null } = {}): LightboxItem {
  return {
    id: s.key,
    title: s.displayName,
    subtitle: s.stateLabel ? `State: ${s.stateLabel}` : undefined,
    href: opts.href,
    hrefLabel: opts.hrefLabel,
    modes: compareModes(designImage(s), buildImage(s, opts.platform)),
  };
}

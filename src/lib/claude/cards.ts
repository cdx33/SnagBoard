import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import { STATUS_WORD, snagId } from "@/lib/exports/format";
import type { ExportIssue, ExportScreen, ExportShot } from "@/lib/exports/types";
import { placeOn } from "@/lib/issues/platforms";
import type { CardInput, ScreenMarkerInput } from "./card-layout";

/** What one issue card shows (SPEC §9.2): which images, the marker, the caption. Pure; sizes are filled in on render. */

export interface CardSpec {
  number: number;
  severity: ExportIssue["severity"];
  designUrl: string;
  shotUrl: string | null;
  input: CardInput;
  designLabel: string;
  buildLabel: string | null;
}

/** Caption lines: "SNAG-12 · P2 · IOS OPEN · ANDROID RESOLVED · PDP - DEFAULT › PRICE", then Expected or "design only". */
export function cardCaption(i: ExportIssue, screen: Pick<ExportScreen, "displayName"> | undefined, platform: Platform | null, shot: ExportShot | null): string[] {
  const statuses = i.platforms.map((p) => `${PLATFORM_LABEL[p.platform]} ${STATUS_WORD[p.status]}`).join(" · ");
  const lines = [[snagId(i.number), i.severity, statuses, `${screen?.displayName ?? "Unknown screen"} › ${i.elementName}`].filter(Boolean).join(" · ")];
  if (i.expected) lines.push(`${i.expectedConfirmed ? "Expected" : "Expected (unconfirmed)"}: ${i.expected}`);
  if (platform && !shot) lines.push(`No ${PLATFORM_LABEL[platform]} build shot — design only`);
  if (i.duplicateOf !== null) lines.push(`Duplicate of ${snagId(i.duplicateOf)}`);
  return lines;
}

/**
 * The card of `i` on `platform`: the design, and the shot the issue sits on for that platform (its own older shot
 * for a build issue, from `shotById`), else the platform's current shot.
 */
export function cardSpec(
  i: ExportIssue,
  screen: ExportScreen,
  platform: Platform | null,
  shotById: (id: string) => ExportShot | null,
): CardSpec {
  const current = platform ? screen.buildShots[platform] : null;
  const place = platform ? placeOn(i, platform, current?.id ?? null) : { buildShotId: null, geometry: { x: i.x, y: i.y, w: i.w, h: i.h }, own: true };
  let shot: ExportShot | null = current;
  // A build issue is drawn on the shot it sits on; without one the card shows the frame centre, unmarked.
  if (i.target === "build") shot = place.buildShotId ? (place.buildShotId === current?.id ? current : shotById(place.buildShotId)) : null;
  const frame = { width: screen.frameW, height: screen.frameH };
  return {
    number: i.number,
    severity: i.severity,
    designUrl: screen.imageUrl,
    shotUrl: shot?.url ?? null,
    input: {
      frame,
      design: { width: screen.imageW, height: screen.imageH },
      shot: shot ? { width: shot.width, height: shot.height, overlay: shot.overlay ?? null } : null,
      target: i.target,
      shape: i.shape,
      geometry: place.geometry,
      caption: cardCaption(i, screen, platform, shot),
    },
    designLabel: "DESIGN",
    buildLabel: shot && platform ? `${PLATFORM_LABEL[platform]} BUILD · ROUND ${shot.round}${current && shot.id !== current.id ? " (OLDER SHOT)" : ""}` : null,
  };
}

/** Markers of the in-scope issues on one screen + platform's full-screen files. */
export function screenMarkers(list: readonly ExportIssue[], screen: ExportScreen, platform: Platform): ScreenMarkerInput[] {
  const current = screen.buildShots[platform];
  const out: ScreenMarkerInput[] = [];
  for (const i of list) {
    if (i.screenKey !== screen.key || !i.platforms.some((p) => p.platform === platform)) continue;
    const place = placeOn(i, platform, current?.id ?? null);
    // Build issues are drawn only when they sit on the current shot shown in the file.
    if (i.target === "build" && (!current || place.buildShotId !== current.id)) continue;
    out.push({ number: i.number, target: i.target, shape: i.shape, geometry: place.geometry, severity: i.severity });
  }
  return out;
}

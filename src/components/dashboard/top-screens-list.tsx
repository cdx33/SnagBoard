"use client";

import Link from "next/link";
import { useHoverPreview } from "@/components/images/hover-preview";
import { screenItem } from "@/components/images/items";
import { Lightbox, useLightbox } from "@/components/images/lightbox";
import { ThumbButton } from "@/components/images/thumb-button";
import type { ProjectStats } from "@/lib/stats-types";
import { stepPath } from "@/lib/step/types";
import type { IssueRowInfo } from "./issue-table";

const THUMB_PX = 40;

/** "Screens with most open issues" rows with a thumbnail that enlarges (SPEC §8, §11.1). */
export function TopScreensList({ slug, rows, images }: { slug: string; rows: ProjectStats["topScreens"]; images: Record<string, IssueRowInfo["images"]> }) {
  const lightbox = useLightbox();
  const preview = useHoverPreview();
  const withImages = rows.filter((s) => images[s.key]);
  return (
    <>
      <ol className="flex flex-col">
        {rows.map((s) => {
          const im = images[s.key];
          return (
            <li key={s.key} className="flex items-center gap-2 border-t py-1.5 first:border-t-0">
              {im ? (
                <ThumbButton
                  src={im.thumbUrl}
                  name={s.displayName}
                  thumbW={im.thumbW}
                  thumbH={im.thumbH}
                  height={THUMB_PX}
                  onClick={() => lightbox.open(withImages.findIndex((x) => x.key === s.key))}
                  {...preview.bind({ src: im.imageUrl, width: im.imageW, height: im.imageH, alt: s.displayName })}
                />
              ) : null}
              <Link href={stepPath(slug, s.key)} className="flex min-w-0 flex-1 items-center gap-2 text-sm hover:underline">
                <span className="min-w-0 flex-1 truncate" title={s.stateLabel ? `${s.displayName} · ${s.stateLabel}` : s.displayName}>
                  {s.displayName}
                  {s.stateLabel ? <span className="text-muted-foreground"> · {s.stateLabel}</span> : null}
                </span>
                <span className="font-semibold tabular-nums">{s.open}</span>
              </Link>
            </li>
          );
        })}
      </ol>
      {preview.element}
      {lightbox.props.open ? (
        <Lightbox {...lightbox.props} items={withImages.map((s) => screenItem(images[s.key]!, { href: stepPath(slug, s.key), hrefLabel: "Open step" }))} />
      ) : null}
    </>
  );
}

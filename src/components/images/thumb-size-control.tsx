"use client";

import { Segmented } from "@/components/app/segmented";
import { THUMB_SIZE_LABEL, THUMB_SIZES, type ThumbSize } from "@/lib/images/sizes";

const OPTIONS = THUMB_SIZES.map((s) => ({ value: s, label: THUMB_SIZE_LABEL[s], hint: { s: "Small thumbnails", m: "Medium thumbnails", l: "Large thumbnails" }[s] }));

/** S / M / L thumbnail size (SPEC §11.1). */
export function ThumbSizeControl({ size, onChange, className }: { size: ThumbSize; onChange: (size: ThumbSize) => void; className?: string }) {
  return <Segmented label="Thumbnail size" options={OPTIONS} value={size} onChange={onChange} className={className} />;
}

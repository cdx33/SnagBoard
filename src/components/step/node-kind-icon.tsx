import { ComponentIcon, FrameIcon, ImageIcon, ShapesIcon, SquareIcon, TypeIcon } from "lucide-react";
import type { TreeKind } from "@shared/design-tree";
import { cn } from "cn";

/** A design node's type icon (B16 hover label, breadcrumb, element rows). */
export function NodeKindIcon({ kind, type, className }: { kind: TreeKind | null; type?: string | null; className?: string }) {
  const c = cn("size-3 shrink-0", className);
  if (kind === "text") return <TypeIcon className={c} aria-hidden />;
  if (kind === "icon") return <ShapesIcon className={c} aria-hidden />;
  if (kind === "image") return <ImageIcon className={c} aria-hidden />;
  if (kind === "container") return type === "INSTANCE" || type === "COMPONENT" ? <ComponentIcon className={c} aria-hidden /> : <FrameIcon className={c} aria-hidden />;
  return <SquareIcon className={c} aria-hidden />;
}

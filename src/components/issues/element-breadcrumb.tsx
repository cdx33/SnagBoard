"use client";

import { Fragment } from "react";
import { ChevronRightIcon } from "lucide-react";
import { lineage, nodeById, type DesignNode } from "@shared/design-tree";
import { elementSourceTag, type IssueElement } from "@shared/element";
import { formatPx } from "@/lib/step/measure";
import { NodeKindIcon } from "@/components/step/node-kind-icon";

/**
 * An issue's element as a breadcrumb (SPEC §6.2, B16): `Header › Actions › Close icon (icon · 24×24)`. With the
 * screen's tree and `onPick`, every level is a button that retargets the issue to that node.
 */
export function ElementBreadcrumb({
  element,
  nodes,
  onPick,
  testId,
}: {
  element: IssueElement;
  nodes: readonly DesignNode[] | null;
  onPick?: (index: number) => void;
  testId?: string;
}) {
  const node = nodes && element.nodeId ? nodeById(nodes, element.nodeId) : null;
  const chain = nodes && node && onPick ? lineage(nodes, node.index) : null;
  const tag = elementSourceTag(element);
  return (
    <div data-testid={testId} data-node={element.nodeId ?? undefined} className="flex min-w-0 flex-wrap items-center gap-x-0.5 text-xs leading-5">
      <NodeKindIcon kind={element.kind} type={element.type} className="text-muted-foreground mr-0.5" />
      {chain && nodes && node && onPick ? (
        <nav aria-label="Element levels" className="contents">
          {chain.map((i, k) => (
            <Fragment key={i}>
              {k > 0 ? <ChevronRightIcon aria-hidden className="text-muted-foreground size-3" /> : null}
              <button
                type="button"
                className={
                  i === node.index
                    ? "rounded px-0.5 font-medium text-neutral-900 hover:bg-neutral-100"
                    : "text-muted-foreground rounded px-0.5 hover:bg-neutral-100 hover:text-neutral-900"
                }
                aria-current={i === node.index ? "true" : undefined}
                title={i === node.index ? undefined : `Comment on ${nodes[i]!.name} instead`}
                onClick={() => onPick(i)}
              >
                {nodes[i]!.name}
              </button>
            </Fragment>
          ))}
        </nav>
      ) : (
        <span className="font-medium break-words text-neutral-900">{element.path ?? element.name}</span>
      )}
      {element.kind && element.box ? (
        <span className="text-muted-foreground tabular-nums">
          {` (${element.kind} · ${formatPx(element.box.w)}×${formatPx(element.box.h)})`}
        </span>
      ) : null}
      {tag ? (
        <span
          className={
            element.approx
              ? "ml-1 rounded bg-amber-50 px-1 text-[11px] font-medium text-amber-900 ring-1 ring-amber-200"
              : "ml-1 rounded bg-sky-50 px-1 text-[11px] font-medium text-sky-800 ring-1 ring-sky-200"
          }
        >
          {tag}
        </span>
      ) : null}
    </div>
  );
}

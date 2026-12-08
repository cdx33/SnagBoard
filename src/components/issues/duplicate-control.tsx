"use client";

import { CopyIcon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getJson } from "@/lib/api-client";
import { issuePath, type IssueDto, type IssueWithReplies } from "@/lib/issues/types";
import { stepPath } from "@/lib/step/types";

/** Opens another issue by number (it may sit on another screen). */
function useOpenIssue(slug: string) {
  const router = useRouter();
  return async (n: number) => {
    try {
      const { issue } = await getJson<IssueWithReplies>(issuePath(slug, n));
      router.push(`${stepPath(slug, issue.screenKey)}?issue=${n}`);
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : `Couldn't open #${n}.`);
    }
  };
}

function IssueLink({ slug, n }: { slug: string; n: number }) {
  const open = useOpenIssue(slug);
  return (
    <button type="button" className="font-medium text-indigo-700 underline-offset-2 hover:underline" onClick={() => void open(n)}>
      #{n}
    </button>
  );
}

/**
 * Duplicates in the thread (SPEC §6.2): "Mark as duplicate of #…" (Enter saves), then "Duplicate of #12" with "Not a
 * duplicate"; an original lists its duplicates. Suggestions can't be duplicates.
 */
export function DuplicateControl({
  slug,
  issue,
  readOnly,
  onMark,
}: {
  slug: string;
  issue: IssueDto;
  readOnly: boolean;
  onMark: (duplicateOf: number | null) => Promise<unknown>;
}) {
  const id = useId();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  if (issue.status === "suggested" || issue.number === 0) return null;

  const save = async (to: number | null) => {
    setBusy(true);
    try {
      await onMark(to);
      setValue("");
    } catch {
      // the hook already showed why
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-1 text-xs" data-testid="duplicate-control">
      {issue.duplicateOf !== null ? (
        <p className="flex flex-wrap items-center gap-1.5">
          <CopyIcon className="text-muted-foreground size-3.5" aria-hidden />
          <span>
            Duplicate of <IssueLink slug={slug} n={issue.duplicateOf} />
          </span>
          {readOnly ? null : (
            <Button size="xs" variant="ghost" disabled={busy} onClick={() => void save(null)}>
              <XIcon /> Not a duplicate
            </Button>
          )}
        </p>
      ) : issue.duplicates.length === 0 && !readOnly ? (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(value.replace(/^(#|SNAG-)/i, "").trim());
            if (!Number.isInteger(n) || n < 1) {
              toast.error("Type the number of the original issue, like 12.");
              return;
            }
            void save(n);
          }}
        >
          <Label htmlFor={id} className="text-muted-foreground shrink-0 text-xs">
            Mark as duplicate of #
          </Label>
          <Input id={id} inputMode="numeric" placeholder="12" value={value} disabled={busy} onChange={(e) => setValue(e.target.value)} className="h-7 w-20 text-sm" />
          <Button size="xs" variant="outline" type="submit" disabled={busy || value.trim() === ""}>
            Mark
          </Button>
        </form>
      ) : null}
      {issue.duplicates.length > 0 ? (
        <p className="text-muted-foreground" data-testid="duplicates-list">
          Duplicates:{" "}
          {issue.duplicates.map((n, k) => (
            <span key={n}>
              {k > 0 ? ", " : ""}
              <IssueLink slug={slug} n={n} />
            </span>
          ))}
        </p>
      ) : null}
    </div>
  );
}

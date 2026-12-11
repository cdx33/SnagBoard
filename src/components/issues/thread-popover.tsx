"use client";

import { DuplicateControl } from "./duplicate-control";
import { cn } from "cn";
import { CheckIcon, CopyIcon, ExternalLinkIcon, ImageIcon, Maximize2Icon, PencilIcon, PlusIcon, RotateCcwIcon, SendIcon, Share2Icon, Trash2Icon, WrenchIcon, XIcon } from "lucide-react";
import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { LIMITS, PLATFORM_LABEL, POLL_INTERVAL_MS, SEVERITIES, UNDO_TOAST_MS, type Platform } from "@shared/constants";
import { Segmented } from "@/components/app/segmented";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PopoverContent } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { getJson, postJson, requestJson } from "@/lib/api-client";
import { formatAgo, formatDateTime } from "@/lib/format";
import { entryOn, isOnPlatform } from "@/lib/issues/platforms";
import { STATUS_LABEL } from "@/lib/issues/rules";
import { issueBodySchema, replyTextSchema } from "@/lib/issues/schemas";
import { nameFromDescription } from "@/lib/issues/element-name";
import { issuePath, type IssueDto, type IssueWithReplies, type ReplyDto } from "@/lib/issues/types";
import { figmaNodeUrl } from "@shared/design-context";
import type { DesignNode } from "@shared/design-tree";
import { expectedSuggestion, parentText, specText, type IssueElement } from "@shared/element";
import { specLine, type ExpectedSpecs } from "@shared/expected-specs";
import { figmaFrameUrl } from "@/lib/step/types";
import { ElementBreadcrumb } from "./element-breadcrumb";
import { platformFactsText } from "@shared/visual-facts";
import { copyImage } from "@/lib/clipboard";
import { Lightbox, useLightbox } from "@/components/images/lightbox";
import { AnchoredPopover } from "./draft-popover";
import { FeatureSelect, type FeatureChoice } from "./feature-select";
import { AutoDataChip, ElementChip, ExpectedChip, nodeElement } from "./issue-form";
import { TypeChip, TypeChips } from "./issue-type";
import { IssueTimeline } from "./issue-timeline";
import { JIRA_CHIP, PROPOSAL_CHIP, SEVERITY_CHIP, STATUS_CHIP } from "./issue-styles";
import { needsSeverityConfirm } from "@/lib/issues/progress-chips";
import { jiraUrl } from "@/lib/jira";
import { templateTitle } from "@/lib/send/titles";
import type { ScreenIssues } from "./use-screen-issues";

type EditState = {
  elementName: string;
  body: string;
  element: IssueElement | null;
  expectedSpecs: ExpectedSpecs | null;
  error: string | null;
};

const cmdEnter = (fn: () => void) => (e: KeyboardEvent) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    fn();
  }
};

/** Swallows the error after the hook already showed a toast. */
const quiet = (p: Promise<unknown>) => void p.catch(() => undefined);

export function StatusChip({ status }: { status: IssueDto["status"] }) {
  return <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium ring-1", STATUS_CHIP[status])}>{STATUS_LABEL[status]}</span>;
}

export function SeverityChip({ severity }: { severity: IssueDto["severity"] }) {
  return <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1", SEVERITY_CHIP[severity])}>{severity}</span>;
}

/**
 * An issue's thread (SPEC §6.2): details, inline edit, severity, platform chips, Resolve / Won't fix / Reopen on the
 * shown platform, Also on / Remove from, assignee, Accept / Reject for suggestions, Delete (Undo), Copy link,
 * Send to…, last send, replies with a reply box. `issue` is the issue as seen on `platform`.
 */
export function ThreadPopover({
  slug,
  issue,
  actions,
  readOnly,
  withName,
  onClose,
  onCopyLink,
  autoFocus = false,
  onDirtyChange,
  platform,
  platforms,
  assignees,
  features,
  onSend,
  onFixWithVenn,
  canRemoveProposal = false,
  nodes = null,
  figma = null,
}: {
  slug: string;
  issue: IssueDto;
  actions: ScreenIssues;
  readOnly: boolean;
  withName: (action: (name: string) => void) => void;
  /** Esc, click outside or the X. The workspace asks before dropping typed text. */
  onClose: () => void;
  onCopyLink: (issue: IssueDto) => void;
  /** Opened from the keyboard: move focus into the thread (SPEC §12: pins reachable via the list). */
  autoFocus?: boolean;
  /** Unsaved edit or reply text (so closing or leaving asks first, SPEC §6.2). */
  onDirtyChange?: (dirty: boolean) => void;
  /** The platform shown: status actions apply to it. */
  platform: Platform;
  /** The project's platforms. */
  platforms: readonly Platform[];
  /** Assignee names used in the project (suggestions). */
  assignees: readonly string[];
  /** Features the issue can be linked to (empty: no picker). */
  features: readonly FeatureChoice[];
  onSend: (issue: IssueDto) => void;
  /** B17: opens Fix with Venn proposal for this issue. */
  onFixWithVenn?: (issue: IssueDto) => void;
  /** B19: the team may remove the proposal link (×). */
  canRemoveProposal?: boolean;
  /** The screen's design tree (B16): retarget from the breadcrumb while editing. */
  nodes?: readonly DesignNode[] | null;
  /** "Open in Figma": the project's file and the screen's frame. */
  figma?: { fileKey: string; frameNodeId: string | null } | null;
}) {
  const ids = { body: useId(), reply: useId(), assignee: useId(), list: useId() };
  const cardView = useLightbox();
  const [assignee, setAssignee] = useState(issue.assignee ?? "");
  const [seenAssignee, setSeenAssignee] = useState(issue.assignee);
  if (seenAssignee !== issue.assignee) {
    setSeenAssignee(issue.assignee);
    setAssignee(issue.assignee ?? "");
  }
  const saveAssignee = () => {
    const next = assignee.trim() || null;
    if (next === issue.assignee) return;
    if (next !== null && (next.length < LIMITS.assignee.min || next.length > LIMITS.assignee.max)) {
      toast.error(`An assignee name is ${LIMITS.assignee.min}–${LIMITS.assignee.max} characters.`);
      setAssignee(issue.assignee ?? "");
      return;
    }
    quiet(actions.setAssignee(issue, next));
  };
  const multi = platforms.length > 1;
  const here = entryOn(issue, platform);
  const others = platforms.filter((p) => p !== platform);
  const [editing, setEditing] = useState<EditState | null>(null);
  const [saving, setSaving] = useState(false);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);

  const threadKey = issuePath(slug, issue.number);
  const thread = useSWR(threadKey, (url: string) => getJson<IssueWithReplies>(url), {
    refreshInterval: POLL_INTERVAL_MS,
    refreshWhenHidden: false,
    revalidateOnFocus: true,
  });
  const replies = thread.data?.replies ?? [];

  const dirty =
    reply.trim() !== "" ||
    (editing !== null &&
      (editing.elementName !== issue.elementName || editing.body !== issue.body || editing.element !== issue.element || editing.expectedSpecs !== issue.expectedSpecs));
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  // A newer row from the thread poll updates the canvas too.
  const fresh = thread.data?.issue;
  const { refreshRow } = actions;
  useEffect(() => {
    if (fresh && fresh.version > issue.version) refreshRow(fresh);
  }, [fresh, issue.version, refreshRow]);

  const startEdit = () =>
    setEditing({ elementName: issue.elementName, body: issue.body, element: issue.element, expectedSpecs: issue.expectedSpecs, error: null });

  const saveEdit = () => {
    if (!editing || saving) return;
    const body = issueBodySchema.safeParse(editing.body);
    if (!body.success) {
      setEditing({ ...editing, error: body.error.issues[0]?.message ?? "Describe the issue" });
      return;
    }
    // B17: the stored name follows the element chip — the node's / typed name, else the description's first words.
    const element = editing.element;
    const name = element ? element.name.trim().slice(0, LIMITS.elementName.max) : editing.elementName.trim() || nameFromDescription(body.data);
    const elementName = name.length >= LIMITS.elementName.min ? name : nameFromDescription(body.data);
    setSaving(true);
    actions
      .edit(issue, {
        elementName,
        body: body.data,
        ...(element !== issue.element ? { element } : {}),
        ...(editing.expectedSpecs !== issue.expectedSpecs ? { expectedSpecs: editing.expectedSpecs } : {}),
      })
      .then(() => setEditing(null))
      // On a conflict the row is already refreshed; the typed text stays in the form.
      .catch(() => undefined)
      .finally(() => setSaving(false));
  };

  const sendReply = () => {
    const parsed = replyTextSchema.safeParse(reply);
    if (!parsed.success || sending) return;
    withName(() => {
      setSending(true);
      postJson<{ reply: ReplyDto }>(`${threadKey}/replies`, { body: parsed.data })
        .then(({ reply: saved }) => {
          setReply("");
          void thread.mutate((cur) => (cur ? { ...cur, replies: [...cur.replies, saved] } : cur), { revalidate: true });
          actions.bumpReplies(issue.id);
        })
        .catch((err: unknown) => toast.error(err instanceof Error && err.message ? err.message : "Couldn't send the reply. Try again."))
        .finally(() => setSending(false));
    });
  };

  const deleteReply = (r: ReplyDto) => {
    void thread.mutate((cur) => (cur ? { ...cur, replies: cur.replies.filter((x) => x.id !== r.id) } : cur), { revalidate: false });
    const url = `${threadKey}/replies/${r.id}`;
    const pending = requestJson("DELETE", url);
    pending.catch((err: unknown) => {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't delete the reply.");
      void thread.mutate();
    });
    toast("Reply deleted", {
      duration: UNDO_TOAST_MS,
      action: {
        label: "Undo",
        onClick: () => {
          void pending
            .then(() => requestJson("PATCH", url, { restore: true }))
            .then(() => thread.mutate())
            .catch(() => toast.error("Couldn't undo. Try again."));
        },
      },
    });
  };

  const meta = [
    issue.number === 0 ? "Saving…" : `by ${issue.authorName}`,
    formatDateTime(issue.createdAt),
    issue.target === "design" ? "on Design" : "on Build",
    issue.source === "claude" ? "from Claude" : null,
  ].filter(Boolean);

  return (
    <AnchoredPopover geometry={issue}>
      <PopoverContent
        side="right"
        align="start"
        sideOffset={issue.w === null ? 18 : 8}
        collisionPadding={12}
        className="flex max-h-[min(36rem,calc(100dvh-2rem))] w-88 flex-col gap-0 overflow-hidden p-0"
        aria-label={`Issue #${issue.number}`}
        data-thread
        onOpenAutoFocus={(e) => {
          // Mouse users keep their place on the canvas; keyboard users land in the thread.
          if (!autoFocus) e.preventDefault();
        }}
        onInteractOutside={(e) => {
          if (e.target instanceof Element && e.target.closest("[data-sonner-toaster], [role='dialog']")) e.preventDefault();
          else onClose();
        }}
        onEscapeKeyDown={() => onClose()}
        data-testid="issue-thread"
      >
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <span className="text-sm font-semibold tabular-nums">#{issue.number}</span>
          <SeverityChip severity={issue.severity} />
          <StatusChip status={issue.status} />
          {readOnly && issue.type ? <TypeChip type={issue.type} /> : null}
          {multi ? <span className="text-muted-foreground text-xs">on {PLATFORM_LABEL[platform]}</span> : null}
          <div className="ml-auto flex items-center">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="View card"
              title="View card — the design and build crops, large"
              data-testid="view-card"
              onClick={() => cardView.open(0)}
            >
              <Maximize2Icon />
            </Button>
            {cardView.props.open ? (
              <Lightbox
                {...cardView.props}
                items={[
                  {
                    id: String(issue.number),
                    title: `#${issue.number} · ${issue.elementName}`,
                    modes: [
                      {
                        label: "Card",
                        panes: [
                          {
                            src: `/api/p/${slug}/issues/${issue.number}/card.png?platform=${platform}`,
                            width: 0,
                            height: 0,
                            whole: true,
                            label: `Card${multi ? ` · ${PLATFORM_LABEL[platform]}` : ""}`,
                            alt: `Card of issue #${issue.number}: ${issue.elementName}`,
                          },
                        ],
                      },
                    ],
                  },
                ]}
              />
            ) : null}
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Copy card for Claude"
              title="Copy card for Claude — the design and build crops as one image"
              data-testid="copy-card"
              onClick={() => void copyImage(`/api/p/${slug}/issues/${issue.number}/card.png?platform=${platform}`, `SNAG-${issue.number}.png`)}
            >
              <ImageIcon />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Copy link" onClick={() => onCopyLink(issue)}>
              <CopyIcon />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
              <XIcon />
            </Button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-3">
          {editing ? (
            <div className="flex flex-col gap-2" onKeyDown={cmdEnter(saveEdit)} data-testid="issue-edit">
              <ElementChip
                element={editing.element}
                name={editing.element ? "" : editing.elementName}
                nodes={nodes}
                suggestions={[]}
                testId="edit-element"
                onRetarget={(i) => {
                  if (!nodes) return;
                  setEditing({ ...editing, element: nodeElement(nodes, i, editing.element), expectedSpecs: null, error: null });
                }}
                onPick={(pick) => setEditing({ ...editing, element: pick.element, elementName: pick.name, expectedSpecs: null, error: null })}
              />
              <Label htmlFor={ids.body}>Describe the issue</Label>
              <Textarea
                id={ids.body}
                autoFocus
                rows={4}
                maxLength={2000}
                value={editing.body}
                onChange={(e) => setEditing({ ...editing, body: e.target.value, error: null })}
                className="max-h-56 resize-y"
              />
              <div className="flex flex-wrap gap-1.5">
                <ExpectedChip
                  attached={editing.expectedSpecs}
                  suggestion={expectedSuggestion(editing.element)}
                  onAttach={() => setEditing({ ...editing, expectedSpecs: expectedSuggestion(editing.element) })}
                  onRemove={() => setEditing({ ...editing, expectedSpecs: null })}
                  testId="edit-expected"
                />
              </div>
              {editing.error ? (
                <p role="alert" className="text-destructive text-xs">
                  {editing.error}
                </p>
              ) : null}
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button size="sm" onClick={saveEdit} disabled={saving}>
                  Save changes
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              <div className="flex items-start gap-2">
                <p className="font-medium break-words" data-testid="issue-element">
                  {issue.elementName}
                </p>
                {readOnly ? null : (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    className="ml-auto shrink-0"
                    aria-label="Edit"
                    onClick={startEdit}
                  >
                    <PencilIcon />
                  </Button>
                )}
              </div>
              <p className="text-sm break-words whitespace-pre-wrap" data-testid="issue-body">
                {issue.body}
              </p>
              {issue.element?.nodeId ? <ElementFacts element={issue.element} figma={figma} /> : null}
              {issue.expectedSpecs && issue.autoData?.expected ? (
                <AutoDataChip
                  label="Expected"
                  value={specLine(issue.expectedSpecs)}
                  readOnly={readOnly}
                  testId="issue-expected-auto"
                  onConfirm={() => quiet(actions.confirmAuto(issue, "expected"))}
                  onRemove={() => quiet(actions.setExpected(issue, null))}
                />
              ) : (
                <div className="flex flex-wrap" data-testid="issue-expected-wrap">
                  <ExpectedChip
                    attached={issue.expectedSpecs}
                    suggestion={issue.status === "suggested" ? null : expectedSuggestion(issue.element)}
                    disabled={readOnly}
                    onAttach={() => {
                      const next = expectedSuggestion(issue.element);
                      if (next) quiet(actions.setExpected(issue, next));
                    }}
                    onRemove={() => quiet(actions.setExpected(issue, null))}
                    testId="issue-expected"
                  />
                </div>
              )}
              <MeasuredFacts issue={issue} platforms={platforms} />
              <p className="text-muted-foreground text-xs">{meta.join(" · ")}</p>
              {multi ? (
                <ul aria-label="Platforms" className="flex flex-wrap gap-1.5 pt-1" data-testid="platform-chips">
                  {issue.platforms.map((p) => (
                    <li key={p.platform} className="flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs" data-platform={p.platform}>
                      {PLATFORM_LABEL[p.platform]} · <StatusChip status={issue.status === "suggested" ? "suggested" : p.status} />
                    </li>
                  ))}
                </ul>
              ) : null}
              {here?.status === "resolved" && here.resolvedBy ? (
                <p className="text-xs text-green-700">
                  Resolved{multi ? ` on ${PLATFORM_LABEL[platform]}` : ""} by {here.resolvedBy}
                  {here.resolvedAt ? ` · ${formatDateTime(here.resolvedAt)}` : ""}
                </p>
              ) : null}
              {issue.jiraKey || issue.proposalUrl || (issue.lastSentAt && issue.lastSentTo) ? (
                <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" data-testid="last-sent">
                  {issue.jiraKey ? (
                    jiraUrl(issue.jiraKey) ? (
                      <a href={jiraUrl(issue.jiraKey)!} target="_blank" rel="noreferrer" className={cn(JIRA_CHIP, "hover:underline")} data-testid="thread-jira">
                        {issue.jiraKey}
                      </a>
                    ) : (
                      <span className={JIRA_CHIP} data-testid="thread-jira">
                        {issue.jiraKey}
                      </span>
                    )
                  ) : null}
                  {issue.proposalUrl ? (
                    <span className={cn(PROPOSAL_CHIP, "inline-flex items-center gap-1")} data-testid="thread-proposal">
                      <a href={issue.proposalUrl} target="_blank" rel="noreferrer" className="hover:underline" title={issue.proposalUrl}>
                        Proposal
                      </a>
                      {canRemoveProposal && !readOnly ? (
                        <button
                          type="button"
                          aria-label="Remove proposal link"
                          className="text-violet-500 hover:text-violet-900"
                          onClick={() => quiet(actions.removeProposal(issue))}
                          data-testid="thread-proposal-remove"
                        >
                          ×
                        </button>
                      ) : null}
                    </span>
                  ) : null}
                  {issue.lastSentAt && issue.lastSentTo ? (
                    <span>
                      Sent to {templateTitle(issue.lastSentTo)} · {formatAgo(issue.lastSentAt)}
                    </span>
                  ) : null}
                </p>
              ) : null}
            </div>
          )}

          <DuplicateControl slug={slug} issue={issue} readOnly={readOnly} onMark={(to) => actions.markDuplicate(issue, to)} />
          {issue.status !== "suggested" && issue.featureId && issue.autoData?.feature ? (
            <AutoDataChip
              label="Feature"
              value={features.find((f) => f.id === issue.featureId)?.name ?? "a feature"}
              readOnly={readOnly}
              testId="issue-feature-auto"
              onConfirm={() => quiet(actions.confirmAuto(issue, "feature"))}
              onRemove={() => quiet(actions.setFeature(issue, null))}
            />
          ) : issue.status !== "suggested" ? (
            <FeatureSelect
              value={issue.featureId}
              choices={features}
              disabled={readOnly}
              onChange={(featureId) => featureId !== issue.featureId && quiet(actions.setFeature(issue, featureId))}
            />
          ) : null}
          {needsSeverityConfirm(issue) ? (
            <div className="flex items-center gap-2 rounded-md border border-dashed px-2 py-1.5 text-xs" data-testid="severity-unconfirmed">
              <span className="min-w-0 flex-1">
                <span className="font-medium">Severity not confirmed.</span> Claude set {issue.severity} — keep it or pick another.
              </span>
              {readOnly ? null : (
                <Button size="xs" variant="outline" onClick={() => quiet(actions.confirmSeverity(issue))} data-testid="confirm-severity">
                  <CheckIcon /> Confirm {issue.severity}
                </Button>
              )}
            </div>
          ) : null}
          {readOnly ? null : (
            <div className="flex flex-col gap-2">
              <Segmented
                label="Severity"
                value={issue.severity}
                onChange={(severity) => severity !== issue.severity && quiet(actions.setSeverity(issue, severity))}
                options={SEVERITIES.map((s) => ({ value: s, label: s }))}
              />
              <TypeChips label="Type" value={issue.type} onChange={(type) => quiet(actions.setType(issue, type))} />
              <div className="flex flex-wrap gap-2">
                {issue.status === "open" ? (
                  <>
                    <Button
                      size="sm"
                      className="bg-green-600 text-white hover:bg-green-700"
                      onClick={() => quiet(actions.setStatus(issue, "resolved", platform))}
                    >
                      <CheckIcon /> Resolve{multi ? ` on ${PLATFORM_LABEL[platform]}` : ""}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => quiet(actions.setStatus(issue, "wont_fix", platform))}>
                      Won&apos;t fix
                    </Button>
                  </>
                ) : null}
                {issue.status === "resolved" || issue.status === "wont_fix" ? (
                  <Button size="sm" variant="outline" onClick={() => quiet(actions.setStatus(issue, "open", platform))}>
                    <RotateCcwIcon /> Reopen{multi ? ` on ${PLATFORM_LABEL[platform]}` : ""}
                  </Button>
                ) : null}
                {issue.status === "suggested" ? (
                  <>
                    <Button size="sm" onClick={() => quiet(actions.accept(issue))}>
                      <CheckIcon /> Accept
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        onClose();
                        quiet(actions.remove(issue, "reject"));
                      }}
                    >
                      Reject
                    </Button>
                  </>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive ml-auto"
                    onClick={() => {
                      onClose();
                      quiet(actions.remove(issue));
                    }}
                  >
                    <Trash2Icon /> Delete
                  </Button>
                )}
              </div>
            </div>
          )}

          {readOnly ? null : (
            <div className="flex flex-col gap-2">
              {others.length > 0 && issue.number !== 0 ? (
                <div className="flex flex-wrap gap-2">
                  {others.map((q) =>
                    isOnPlatform(issue, q) ? (
                      <Button key={q} size="xs" variant="ghost" onClick={() => quiet(actions.removeFrom(issue, q))}>
                        <XIcon /> Remove from {PLATFORM_LABEL[q]}
                      </Button>
                    ) : (
                      <Button key={q} size="xs" variant="outline" onClick={() => quiet(actions.alsoOn(issue, q))}>
                        <PlusIcon /> Also on {PLATFORM_LABEL[q]}
                      </Button>
                    ),
                  )}
                </div>
              ) : null}
              <div className="flex items-center gap-2">
                <Label htmlFor={ids.assignee} className="text-muted-foreground shrink-0 text-xs">
                  Assignee
                </Label>
                <Input
                  id={ids.assignee}
                  list={ids.list}
                  placeholder="Nobody"
                  maxLength={LIMITS.assignee.max}
                  value={assignee}
                  disabled={issue.number === 0}
                  onChange={(e) => setAssignee(e.target.value)}
                  onBlur={saveAssignee}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      saveAssignee();
                    }
                  }}
                  className="h-7 text-sm"
                />
                <datalist id={ids.list}>
                  {assignees.map((a) => (
                    <option key={a} value={a} />
                  ))}
                </datalist>
                {issue.status !== "suggested" && issue.number !== 0 ? (
                  <Button size="xs" variant="outline" onClick={() => onSend(issue)} className="shrink-0">
                    <Share2Icon /> Send to…
                  </Button>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                {issue.status !== "suggested" && issue.number !== 0 && onFixWithVenn ? (
                  <Button size="xs" variant="outline" onClick={() => onFixWithVenn(issue)} data-testid="fix-with-venn">
                    <WrenchIcon /> Fix with Venn proposal…
                  </Button>
                ) : null}
              </div>
            </div>
          )}

          {issue.status === "suggested" ? null : <IssueTimeline slug={slug} number={issue.number} version={issue.version} />}

          <section aria-label="Replies" className="flex flex-col gap-2 border-t pt-3">
            {thread.isLoading && !thread.data ? <p className="text-muted-foreground text-xs">Loading replies…</p> : null}
            {thread.data && replies.length === 0 ? <p className="text-muted-foreground text-xs">No replies yet.</p> : null}
            <ul className="flex flex-col gap-2">
              {replies.map((r) => (
                <li key={r.id} className="group rounded-md bg-neutral-50 px-2.5 py-2 text-sm">
                  <div className="text-muted-foreground flex items-center gap-1 text-xs">
                    <span className="text-foreground font-medium">{r.authorName}</span> · {formatDateTime(r.createdAt)}
                    {readOnly ? null : (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        className="ml-auto opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                        aria-label="Delete reply"
                        onClick={() => deleteReply(r)}
                      >
                        <Trash2Icon />
                      </Button>
                    )}
                  </div>
                  <p className="break-words whitespace-pre-wrap">{r.body}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {readOnly || issue.number === 0 ? null : (
          <div className="flex items-end gap-2 border-t p-2" onKeyDown={cmdEnter(sendReply)}>
            <Label htmlFor={ids.reply} className="sr-only">
              Reply
            </Label>
            <Textarea
              id={ids.reply}
              rows={1}
              maxLength={2000}
              placeholder="Reply…"
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              className="max-h-32 min-h-9 resize-none py-1.5"
            />
            <Button size="icon-sm" aria-label="Send reply" onClick={sendReply} disabled={sending || reply.trim() === ""}>
              <SendIcon />
            </Button>
          </div>
        )}
      </PopoverContent>
    </AnchoredPopover>
  );
}

/** "Measured" (SPEC §6.2, §9.4): the server's visual facts per platform, for build-side issues. */
function MeasuredFacts({ issue, platforms }: { issue: IssueDto; platforms: readonly Platform[] }) {
  if (issue.target !== "build") return null;
  const facts = issue.visualFacts;
  const rows = facts ? platforms.flatMap((p) => (facts[p] ? [{ p, text: platformFactsText(facts[p]) }] : [])) : [];
  if (facts && rows.length === 0) return null;
  return (
    <div className="text-muted-foreground text-xs" data-testid="issue-measured">
      <span className="font-medium text-neutral-700">Measured:</span>{" "}
      {rows.length === 0 ? (
        "not measured yet — appears in a few seconds."
      ) : rows.length === 1 && platforms.length === 1 ? (
        rows[0]!.text
      ) : (
        <ul className="mt-0.5 flex flex-col gap-0.5">
          {rows.map((r) => (
            <li key={r.p}>
              {PLATFORM_LABEL[r.p]} · {r.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The issue's element (B16, SPEC §6.2 Thread): `Element: Header › Actions › Close icon (icon · 24×24)`, its spec and
 * the parent's auto layout "from Figma", and Open in Figma (the node) with a frame link as a fallback.
 */
function ElementFacts({ element, figma }: { element: IssueElement; figma: { fileKey: string; frameNodeId: string | null } | null }) {
  const spec = specText(element);
  const parent = parentText(element);
  return (
    <div className="flex flex-col gap-0.5 text-xs" data-testid="issue-element-facts">
      <div className="flex items-start gap-1">
        <span className="text-muted-foreground shrink-0 leading-5 font-medium">Element:</span>
        <ElementBreadcrumb element={element} nodes={null} testId="issue-element-path" />
      </div>
      {spec ? (
        <p className="text-muted-foreground" data-testid="issue-element-spec">
          <span className="font-medium text-neutral-700">From Figma:</span> {spec}
        </p>
      ) : null}
      {parent ? (
        <p className="text-muted-foreground" data-testid="issue-element-parent">
          <span className="font-medium text-neutral-700">Parent:</span> {parent}
        </p>
      ) : null}
      {figma?.fileKey && element.nodeId ? (
        <p className="flex items-center gap-2">
          <a
            href={figmaNodeUrl(figma.fileKey, element.nodeId)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-sky-700 hover:underline"
            data-testid="open-in-figma"
          >
            Open in Figma <ExternalLinkIcon className="size-3" aria-hidden />
          </a>
          {figma.frameNodeId ? (
            <a
              href={figmaFrameUrl(figma.fileKey, figma.frameNodeId)}
              target="_blank"
              rel="noreferrer"
              className="text-muted-foreground hover:underline"
              title="If the element link doesn't open, the screen's frame does"
              data-testid="open-frame-in-figma"
            >
              frame
            </a>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

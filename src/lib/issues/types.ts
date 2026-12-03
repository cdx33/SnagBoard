import type { IssueShape, IssueSource, IssueStatus, IssueTarget, Severity } from "@shared/constants";

/** Issue as the API and the step view see it (SPEC §4). Plain JSON: dates are ISO strings. */
export interface IssueDto {
  id: string;
  number: number;
  screenKey: string;
  target: IssueTarget;
  /** The build shot it sits on (target = build). Null if that shot is gone. */
  buildShotId: string | null;
  shape: IssueShape;
  /** 0..1 relative to the target image; `w`/`h` null for pins. */
  x: number;
  y: number;
  w: number | null;
  h: number | null;
  elementName: string;
  body: string;
  severity: Severity;
  status: IssueStatus;
  source: IssueSource;
  roundCreated: number;
  lastConfirmedRound: number | null;
  jiraKey: string | null;
  authorName: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  replyCount: number;
}

export interface ReplyDto {
  id: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface IssueWithReplies {
  issue: IssueDto;
  replies: ReplyDto[];
}

/** 0..1 geometry of a pin (w/h null) or box. */
export interface IssueGeometry {
  x: number;
  y: number;
  w: number | null;
  h: number | null;
}

export function issuePath(slug: string, number: number): string {
  return `/api/p/${slug}/issues/${number}`;
}

export function issueLink(slug: string, screenKey: string, number: number): string {
  return `/p/${slug}/s/${screenKey}?issue=${number}`;
}

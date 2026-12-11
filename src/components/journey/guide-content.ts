import {
  CameraIcon,
  CheckCheckIcon,
  ColumnsIcon,
  FileTextIcon,
  FlagIcon,
  LayoutGridIcon,
  ListChecksIcon,
  MapPinIcon,
  PackageIcon,
  PuzzleIcon,
  RefreshCwIcon,
  SendIcon,
  SmartphoneIcon,
  SparklesIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";
import type { StageId } from "@/lib/journey/types";

/** "How Snagboard works" (SPEC §8.5): one sentence and a small drawing (icons in a row) per stage. */
export const GUIDE_STAGES: Readonly<
  Record<StageId, { text: string; picture: LucideIcon[] }>
> = {
  imported: {
    text: "A design package made from a Figma link becomes a project. Every frame is a Screen, grouped in categories.",
    picture: [PackageIcon, LayoutGridIcon],
  },
  features: {
    text: "Optional: check the features found on the screens (GWP, Recharge…) and match leftover components to a feature, or skip it.",
    picture: [PuzzleIcon, ListChecksIcon],
  },
  screenshots: {
    text: "Add a Build shot of the real app for each screen and platform — paste, drop or click in the build pane.",
    picture: [SmartphoneIcon, CameraIcon],
  },
  review: {
    text: "Compare design and build, pin an Issue wherever they differ, then Mark reviewed & next. Every screen once is the first pass.",
    picture: [ColumnsIcon, MapPinIcon],
  },
  triage: {
    text: "Accept or reject Claude's suggestions, confirm P1/P2 severities, then Send the issues to Jira or a Venn proposal (or Mark handed off).",
    picture: [SparklesIcon, CheckCheckIcon, SendIcon],
  },
  fixing: {
    text: "Developers fix the issues. When the next build is ready, the team starts a new Round.",
    picture: [WrenchIcon, RefreshCwIcon],
  },
  recheck: {
    text: "Add the new build's screenshots, then mark each earlier issue Fixed or Still there. Other screens are an optional spot-check.",
    picture: [CameraIcon, CheckCheckIcon],
  },
  signoff: {
    text: "No P1/P2 left open: send the Round report and a Client update.",
    picture: [FileTextIcon, FlagIcon],
  },
};

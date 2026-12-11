import {
  CopyPlusIcon,
  ArrowLeftRightIcon,
  CheckCircle2Icon,
  ColumnsIcon,
  CopyIcon,
  HandIcon,
  HelpCircleIcon,
  KeyboardIcon,
  LayersIcon,
  LayoutGridIcon,
  LinkIcon,
  ListChecksIcon,
  type LucideIcon,
  MessageSquarePlusIcon,
  MonitorSmartphoneIcon,
  MoveIcon,
  PanelLeftIcon,
  PanelRightIcon,
  PipetteIcon,
  RulerIcon,
  ScanSearchIcon,
  SendIcon,
  TypeIcon,
  ZoomInIcon,
} from "lucide-react";

export interface HelpRow {
  icon: LucideIcon;
  name: string;
  description: string;
  /** Keys, shown as separate <kbd>s. */
  keys: readonly string[];
}

export interface HelpSection {
  title: string;
  rows: readonly HelpRow[];
}

/** "Tools & shortcuts" (SPEC §6.1 Help, §11): one list for the step popover and the dashboard's `?` sheet. */
export const HELP_SECTIONS: readonly HelpSection[] = [
  {
    title: "Tools",
    rows: [
      { icon: MessageSquarePlusIcon, name: "Comment", description: "Click an image for a pin, drag for a box.", keys: ["C"] },
      { icon: HandIcon, name: "Hand", description: "Drag to pan. Or hold Space with any tool.", keys: ["H"] },
      { icon: PipetteIcon, name: "Colour picker", description: "Click copies the hex; Shift+click the spec line. Esc leaves.", keys: ["I"] },
      { icon: ScanSearchIcon, name: "Inspect", description: "Hover the design (or the build, in Comment mode) to see the element's specs.", keys: ["hover"] },
      { icon: RulerIcon, name: "Measure", description: "Hold Alt/⌥ while hovering for spacing to the neighbours.", keys: ["Alt/⌥", "hover"] },
      { icon: ScanSearchIcon, name: "Deeper / parent", description: "Comment on the element inside (Ctrl/⌘+click) or around it (Alt/⌥+click).", keys: ["Ctrl/⌘", "click"] },
      { icon: ScanSearchIcon, name: "Levels", description: "While hovering: go to the parent or one level deeper.", keys: ["[", "]"] },
      { icon: MessageSquarePlusIcon, name: "Box without snap", description: "Boxes snap to element edges; hold Shift to draw freely.", keys: ["Shift", "drag"] },
    ],
  },
  {
    title: "View & compare",
    rows: [
      { icon: ColumnsIcon, name: "Side by side", description: "Design left, build right, scrolled together.", keys: ["O"] },
      { icon: LayersIcon, name: "Overlay", description: "Build on top of the design, with opacity and Difference.", keys: ["O"] },
      { icon: MoveIcon, name: "Align", description: "Line the screenshot up with the design: arrows move it, + / − scale it.", keys: ["A"] },
      { icon: ZoomInIcon, name: "Zoom", description: "In / out, Fit screen. Ctrl/⌘ + scroll zooms at the cursor.", keys: ["+", "−", "0"] },
      { icon: TypeIcon, name: "Specs outlines", description: "Thin outlines on the design's text elements.", keys: ["S"] },
      { icon: ListChecksIcon, name: "Feature outlines", description: "Dashed boxes around the features found on this screen.", keys: ["F"] },
      { icon: PanelLeftIcon, name: "Specs legend", description: "Fonts and colours of this screen; click a row to highlight.", keys: [] },
      { icon: PanelRightIcon, name: "Side panel", description: "Issues, Specs and the Inspector.", keys: [] },
    ],
  },
  {
    title: "Review",
    rows: [
      { icon: MonitorSmartphoneIcon, name: "iOS / Android", description: "Switch the platform you are checking.", keys: ["P"] },
      { icon: CheckCircle2Icon, name: "Reviewed", description: "Mark the shown platform reviewed (or not).", keys: ["R"] },
      { icon: ArrowLeftRightIcon, name: "Mark reviewed & next", description: "Marks it, then the other platform or the next screen.", keys: [] },
      { icon: CopyIcon, name: "Paste a screenshot", description: "Adds the build shot for the shown platform.", keys: ["Ctrl/⌘", "V"] },
      {
        icon: LayersIcon,
        name: "Stitch screenshots",
        description: "Drop or choose 2–6 overlapping screenshots of a long screen; check the seams, then Use this.",
        keys: [],
      },
    ],
  },
  {
    title: "Issues",
    rows: [
      { icon: KeyboardIcon, name: "Severity", description: "Open thread: set P1 / P2 / P3.", keys: ["1", "2", "3"] },
      { icon: CheckCircle2Icon, name: "Resolve / reopen", description: "Open thread, on the shown platform.", keys: ["E"] },
      { icon: ArrowLeftRightIcon, name: "Previous / next issue", description: "Open thread: move through the list.", keys: ["↑", "↓"] },
      { icon: SendIcon, name: "Save", description: "Save a comment, an edit or a reply.", keys: ["Ctrl/⌘", "Enter"] },
      { icon: HelpCircleIcon, name: "Cancel / close", description: "A comment, a thread, the map or a dialog.", keys: ["Esc"] },
    ],
  },
  {
    title: "Map & navigation",
    rows: [
      { icon: ArrowLeftRightIcon, name: "Previous / next screen", description: "In re-check: only screens still to re-check.", keys: ["←", "→"] },
      { icon: LayoutGridIcon, name: "Map", description: "All screens; type to search, Enter jumps.", keys: ["M"] },
      { icon: LinkIcon, name: "Share", description: "Copies a link to this screen, platform and issue.", keys: [] },
      { icon: CopyPlusIcon, name: "Mark screen as duplicate", description: "Hides a repeated screen (not deleted); its issues can move to the original.", keys: ["Shift", "D"] },
      { icon: HelpCircleIcon, name: "Tools & shortcuts", description: "This list.", keys: ["?"] },
    ],
  },
];

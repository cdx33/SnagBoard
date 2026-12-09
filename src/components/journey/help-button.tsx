"use client";

import { ShortcutsHotkey } from "@/components/step/shortcuts-dialog";
import { useJourneyActions } from "./journey-actions";

/** The dashboard / Features `?`: Tools & shortcuts with the pin legend, linking the guide. */
export function JourneyHelpButton() {
  const { openGuide } = useJourneyActions();
  return <ShortcutsHotkey onGuide={openGuide} />;
}

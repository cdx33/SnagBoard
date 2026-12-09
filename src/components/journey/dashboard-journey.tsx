"use client";

import type { JourneyPayload } from "@/lib/journey/types";
import { JourneyCompact, useJourney } from "./journey-compact";

/** Top-bar chip on server-rendered pages: starts from the server's journey, then follows the poll. */
export function TopBarJourney({
  slug,
  initial,
  dashboard = false,
}: {
  slug: string;
  initial: JourneyPayload;
  dashboard?: boolean;
}) {
  const { data } = useJourney(slug, initial);
  return <JourneyCompact slug={slug} data={data} dashboard={dashboard} wide />;
}

import "server-only";
import { cookies } from "next/headers";
import { NAME_COOKIE } from "@shared/constants";
import { displayNameSchema } from "@shared/display-name";

/** The trust-based display name from the `snag_name` cookie (SPEC §2), or null. */
export async function getDisplayName(): Promise<string | null> {
  const raw = (await cookies()).get(NAME_COOKIE)?.value;
  if (!raw) return null;
  try {
    const parsed = displayNameSchema.safeParse(decodeURIComponent(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

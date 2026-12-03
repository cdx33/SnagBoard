import { LAST_SCREEN_COOKIE, LAST_SCREEN_STORAGE_PREFIX } from "@shared/constants";

const ONE_YEAR_S = 365 * 24 * 60 * 60;

/**
 * Remembers the last screen of a project (SPEC §6): `localStorage["snag:last:<slug>"]` plus a cookie
 * mirror scoped to `/p/<slug>` so the server can open it directly. Browser only.
 */
export function saveLastScreen(slug: string, key: string): void {
  try {
    window.localStorage.setItem(`${LAST_SCREEN_STORAGE_PREFIX}${slug}`, key);
  } catch {
    // storage blocked: the cookie still works
  }
  document.cookie = `${LAST_SCREEN_COOKIE}=${encodeURIComponent(key)}; Path=/p/${slug}; Max-Age=${ONE_YEAR_S}; SameSite=Lax`;
}

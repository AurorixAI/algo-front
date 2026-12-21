/**
 * The language of the profile against the language of the page, settled ONCE before a page of the cabinet is shown
 * (UZ_SPEC §10 п. 4–5).  Only `AuthGuard` calls it: not `refreshProfile`, not `SessionSync`.  Browser and network are injected.
 *
 *  1. An explicit choice made before the sign-in (kept in the tab) goes to the profile now, and is erased.  A refused save leaves
 *     the profile as it was.
 *  2. The profile wins over the cookie: when they differ, go to the same page with `?lang=<profile>` (the middleware sets the cookie).
 *     The cookie already right while this build is the other language (no second container): nothing to do, so no loop.
 * A cookie without an explicit choice never changes the profile.
 */
import { UZ_ENABLED, LANG_COOKIE } from "./lang";
import { EXPLICIT_CHOICE_KEY, knownLang, normalizeLang, profileSyncTarget, readCookie, switchAddress } from "./lang-switch";

export interface LangSyncEnv {
  enabled?: boolean;
  profileLanguage: string | null | undefined;
  cookieString: string;
  location: { pathname: string; search: string; hash?: string };
  storage: { getItem(key: string): string | null; removeItem(key: string): void };
  saveProfile(language: string): Promise<void>;
}

/** The address to go to (the page must not be shown), or null (show the page). */
export async function settleLanguage(env: LangSyncEnv): Promise<string | null> {
  if (!(env.enabled ?? UZ_ENABLED)) return null;
  let profile = normalizeLang(env.profileLanguage);
  let chosen: string | null = null;
  try { chosen = env.storage.getItem(EXPLICIT_CHOICE_KEY); } catch { chosen = null; }
  if (chosen !== null) {
    try { env.storage.removeItem(EXPLICIT_CHOICE_KEY); } catch { /* nothing to erase */ }
    const wanted = knownLang(chosen);
    if (wanted && wanted !== profile) {
      try {
        await env.saveProfile(wanted);
        profile = wanted;
      } catch { /* refused: the profile stays */ }
    }
  }
  const target = profileSyncTarget(profile, readCookie(env.cookieString, LANG_COOKIE));
  return target ? switchAddress(env.location, target) : null;
}

/** `sessionStorage` that never throws (a private window or a blocked storage reads as empty). */
export function safeSessionStorage(): LangSyncEnv["storage"] {
  return {
    getItem: (key) => { try { return window.sessionStorage.getItem(key); } catch { return null; } },
    removeItem: (key) => { try { window.sessionStorage.removeItem(key); } catch { /* nothing */ } },
  };
}

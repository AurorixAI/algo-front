/**
 * The language of THE CENTRE of the signed-in person (`organizations.settings.default_language`): the language it speaks to people the system does not know yet.
 * The links for students (an exam, a diagnostic) carry it: `withCentreLanguage` (`./lang-switch`).  `null`: the centre has not chosen (the link is as it always was).
 */
import { knownLang } from "./lang-switch";
import type { Lang } from "./lang";
import { useAuthStore } from "./store";

/** The language of the centre from the sign-in (`org`) or from `/auth/me` (`user.org_default_language`); `ru` / `uz` or `null`. */
export function centreLanguageOf(state: { org?: { default_language?: string | null } | null; user?: { org_default_language?: string | null } | null }): Lang | null {
  return knownLang(state.org?.default_language ?? state.user?.org_default_language ?? null);
}

export function useCentreLanguage(): Lang | null {
  return useAuthStore((state) => centreLanguageOf(state));
}

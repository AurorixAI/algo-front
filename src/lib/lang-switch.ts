/**
 * The choice of the language (UZ_SPEC §10 п. 4–5).  Pure: no React, no network, so node:test loads it directly.
 *
 * The switch is a link to the SAME address with `?lang=uz|ru`; the middleware answers with `Set-Cookie` (a year; a cookie set
 * from JavaScript lives 7 days in Safari) and sends the browser back to the address without the parameter.  nginx then picks
 * the container of the language by that cookie.  The links of a centre carry `?lang_default=uz`: it counts only when there is no
 * cookie yet.  An EXPLICIT choice made before sign-in lives in the `sessionStorage` of the tab and goes to the profile after the
 * sign-in; a cookie without an explicit choice never changes the profile.
 */
import type { Lang } from "./lang";

export const LANG_PARAM = "lang";
export const LANG_DEFAULT_PARAM = "lang_default";
export const EXPLICIT_CHOICE_KEY = "algo_lang_choice";
/** A year, in seconds. */
export const LANG_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** `uz` is Uzbek; `ru`, the old `en` and anything else is Russian (the profile may still hold `en`). */
export function normalizeLang(value: unknown): Lang {
  return value === "uz" ? "uz" : "ru";
}

/** `uz` / `ru` as written, anything else (empty, `en`, junk) is not a language of this site: null. */
export function knownLang(value: unknown): Lang | null {
  return value === "uz" || value === "ru" ? value : null;
}

/**
 * The link of a CENTRE for a person the system does not know yet (an exam `/e/<code>`, a diagnostic `/d/<code>`): for an Uzbek centre it carries `?lang_default=uz`
 * (it counts only while the person has no cookie of his own); for a Russian centre, or one that has not chosen, the address is returned byte for byte.
 */
export function withCentreLanguage(link: string, centreLang: unknown): string {
  return centreLang === "uz" ? `${link}${link.includes("?") ? "&" : "?"}${LANG_DEFAULT_PARAM}=uz` : link;
}

/** The address of the same page in another language: the path, the query without `lang` / `lang_default`, the hash. */
export function switchAddress(location: { pathname: string; search: string; hash?: string }, lang: Lang): string {
  const params = new URLSearchParams(location.search);
  params.delete(LANG_PARAM);
  params.delete(LANG_DEFAULT_PARAM);
  params.set(LANG_PARAM, lang);
  return `${location.pathname}?${params.toString()}${location.hash ?? ""}`;
}

export interface LangParamAnswer {
  /** Where to send the browser: the same address without `lang` / `lang_default`. */
  redirectTo: string;
  /** The language to put in the cookie, or null (a `lang_default` while a cookie exists, or a junk value). */
  setCookie: Lang | null;
}

/**
 * What the middleware does with `?lang=` / `?lang_default=`: null when the address carries neither.
 * `lang` is the person's explicit choice and always wins; `lang_default` (a link of a centre) only fills an empty place.
 */
export function langParamAnswer(url: { pathname: string; search: string; hash?: string }, cookieLang: string | undefined): LangParamAnswer | null {
  const params = new URLSearchParams(url.search);
  const has = params.has(LANG_PARAM);
  const hasDefault = params.has(LANG_DEFAULT_PARAM);
  if (!has && !hasDefault) return null;
  const chosen = knownLang(params.get(LANG_PARAM));
  const fallback = knownLang(params.get(LANG_DEFAULT_PARAM));
  params.delete(LANG_PARAM);
  params.delete(LANG_DEFAULT_PARAM);
  const rest = params.toString();
  const redirectTo = `${url.pathname}${rest ? `?${rest}` : ""}${url.hash ?? ""}`;
  if (chosen) return { redirectTo, setCookie: chosen };
  if (!cookieLang && fallback) return { redirectTo, setCookie: fallback };
  return { redirectTo, setCookie: null };
}

/**
 * The page asks: the profile says one language, the cookie another.  The profile wins after the sign-in: go to the same page
 * with `?lang=<profile>`.  The cookie already right, even if this build is the other language (there is no second container):
 * do nothing, so there is no loop.  Only the guard of the cabinet and the moment right after a sign-in call this.
 */
export function profileSyncTarget(profileLang: unknown, cookieLang: string | undefined): Lang | null {
  const wanted = normalizeLang(profileLang);
  const have = knownLang(cookieLang) ?? "ru";
  return wanted === have ? null : wanted;
}

/** The value of one cookie in a `document.cookie` string. */
export function readCookie(cookieString: string, name: string): string | undefined {
  for (const part of cookieString.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

// ── what a person has typed on a page of a link survives the change of the language (the reload) ───────────────────────

export const PAGE_DRAFT_KEY = "algo_page_draft";
type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
/** How long the kept fields live: the reload takes seconds; a draft that was left (the tab closed) is not given back to somebody else minutes later. */
export const PAGE_DRAFT_LIFETIME_MS = 2 * 60 * 1000;

/** Keeps the typed fields for the time of the reload: only this page's path, only text, only until it is read once. */
export function stashPageDraft(storage: DraftStorage | null | undefined, pathname: string, fields: Record<string, string>, now: number = Date.now()): void {
  try { storage?.setItem(PAGE_DRAFT_KEY, JSON.stringify({ pathname, fields, at: now })); } catch { /* private mode: the fields are simply empty after the reload */ }
}

/** Reads the kept fields ONCE and erases them; fields of another page (another path) or older than two minutes are erased and not given. */
export function takePageDraft(storage: DraftStorage | null | undefined, pathname: string, now: number = Date.now()): Record<string, string> | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PAGE_DRAFT_KEY);
    storage.removeItem(PAGE_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { pathname?: unknown; fields?: unknown; at?: unknown };
    if (parsed.pathname !== pathname || !parsed.fields || typeof parsed.fields !== "object") return null;
    if (typeof parsed.at !== "number" || now - parsed.at > PAGE_DRAFT_LIFETIME_MS) return null;
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed.fields as Record<string, unknown>)) if (typeof value === "string") out[key] = value;
    return out;
  } catch {
    return null;
  }
}

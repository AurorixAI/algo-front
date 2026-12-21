/**
 * The language of THIS build (UZ_SPEC §7). One Dockerfile, build argument `ALGO_LANG`: `ru` (default) or `uz`.
 * The screens' texts are translated at build time by `i18n/loader.cjs`; this constant is for the code that has to
 * choose by language: dates, months, plural forms, money, the `X-Lang` header, <html lang>.
 * The Russian build never has the loader, and the value is inlined, so the other branch is dropped.
 */
export type Lang = "ru" | "uz";

export const LANG: Lang = process.env.NEXT_PUBLIC_ALGO_LANG === "uz" ? "uz" : "ru";

/** The cookie that tells nginx (and the page) which build to serve; a year, set by the language switch. */
export const LANG_COOKIE = "algo_lang";

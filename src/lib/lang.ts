/**
 * The language of THIS build (UZ_SPEC §7, §10). One Dockerfile, build argument `ALGO_LANG`: `ru` (default) or `uz`.
 * The screens' texts are translated at build time by `i18n/loader.cjs`; this constant is for the code that has to
 * choose by language: dates, months, plural forms, money, the `X-Lang` header, <html lang>.
 * The Russian build never has the loader, and the value is inlined, so the other branch is dropped.
 * Not for `lib/portable`: that code is shared with other builds and takes the language as a parameter.
 */
export type Lang = "ru" | "uz";

export const LANG: Lang = process.env.NEXT_PUBLIC_ALGO_LANG === "uz" ? "uz" : "ru";

/** The cookie that tells nginx (and the page) which build to serve; a year, set by the middleware on `?lang=`. */
export const LANG_COOKIE = "algo_lang";

/**
 * The switch of the language CHOICE (the switcher, the field in the settings). False until the P8 commit turns it on:
 * until then Uzbek opens only by `?lang=uz` (stage, snapshots, the native speaker). One image for stage and prod.
 */
export const UZ_ENABLED = false;

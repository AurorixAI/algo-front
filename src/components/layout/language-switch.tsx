"use client";

import { useState } from "react";
import { authApi } from "@/lib/api";
import { LANG, UZ_ENABLED, type Lang } from "@/lib/lang";
import { EXPLICIT_CHOICE_KEY, switchAddress } from "@/lib/lang-switch";
import { cn } from "@/lib/utils";

/** The two languages are written in themselves, in every build: not translated (a `keep` entry of the dictionary). */
const LABELS: Record<Lang, string> = { uz: "Oʻzbekcha", ru: "Русский" };
const ORDER: Lang[] = ["uz", "ru"];

const REFUSAL = "Не удалось сменить язык. Попробуйте ещё раз.";

/**
 * The choice of the language (design of 22.12, UZ_SPEC §10).  One control, three places:
 *  - `corner`: the pages before the sign-in, top right; the choice waits in the tab (`sessionStorage`) and goes to the profile after the sign-in;
 *  - `menu`: the menu of the person (desktop) and «Ещё» (phone): the row «Язык» before «Выйти»; it saves to the profile FIRST, then reloads;
 *    a refused save changes nothing and says so right under the control;
 *  - `field`: the field of the centre's settings («Язык для новых сотрудников и учеников»): a value of a form, nothing reloads.
 * Hidden until `UZ_ENABLED` (P8); a link of Uzbek is still opened by `?lang=uz`.
 */
export function LanguageSwitch(props: {
  variant: "corner" | "menu" | "field" | "page";
  /** `field` only: the value and the change. */
  value?: Lang;
  onChange?: (lang: Lang) => void;
  disabled?: boolean;
  /** `field` only: the id of the label that names it. */
  labelledBy?: string;
  testId?: string;
  /** `page` only: called just before the page reloads in the other language (the page keeps what the person has typed). */
  beforeSwitch?: () => void;
}) {
  const { variant, value, onChange, disabled = false, labelledBy, testId = "language-switch", beforeSwitch } = props;
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  if (!UZ_ENABLED) return null;

  const current: Lang = variant === "field" ? value ?? "ru" : LANG;

  const pick = async (lang: Lang, event: React.MouseEvent<HTMLElement>) => {
    event.preventDefault();
    if (busy || disabled || lang === current) return;
    if (variant === "field") {
      onChange?.(lang);
      return;
    }
    const target = switchAddress(window.location, lang);
    if (variant === "page") {
      // a page of a link (exam, diagnostic): no profile, no sign-in to wait for - the cookie of the middleware carries the choice
      beforeSwitch?.();
      window.location.assign(target);
      return;
    }
    if (variant === "corner") {
      try { window.sessionStorage.setItem(EXPLICIT_CHOICE_KEY, lang); } catch { /* private mode: the cookie still carries the choice */ }
      window.location.assign(target);
      return;
    }
    setBusy(true);
    setRefusal(null);
    try {
      await authApi.updateProfile({ language: lang });
      window.location.assign(target);
    } catch {
      setRefusal(REFUSAL);
      setBusy(false);
    }
  };

  const segments = (
    <div
      role="group"
      aria-labelledby={variant === "menu" ? "language-switch-label" : labelledBy}
      data-testid={testId}
      className={cn("inline-flex rounded-xl bg-slate-100 p-0.5", variant === "corner" && "bg-white/70 shadow-sm ring-1 ring-slate-200/70")}
    >
      {ORDER.map((lang) => {
        const active = lang === current;
        const className = cn(
          "inline-flex min-h-[44px] items-center justify-center rounded-lg px-3 text-xs font-semibold outline-none transition-colors sm:min-h-[32px]",
          "focus-visible:ring-2 focus-visible:ring-primary-500",
          active ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700",
          (busy || disabled) && "opacity-60",
        );
        return variant === "field" ? (
          <button key={lang} type="button" lang={lang} aria-pressed={active} disabled={disabled} data-testid={`${testId}-${lang}`} onClick={(event) => void pick(lang, event)} className={className}>
            {LABELS[lang]}
          </button>
        ) : (
          <a key={lang} href={`?lang=${lang}`} lang={lang} aria-current={active ? "true" : undefined} data-testid={`${testId}-${lang}`} onClick={(event) => void pick(lang, event)} className={className}>
            {LABELS[lang]}
          </a>
        );
      })}
    </div>
  );

  if (variant === "corner") return <div className="absolute right-4 top-4 z-20 sm:right-6 sm:top-5">{segments}</div>;
  if (variant === "page") return <div className="absolute right-3 top-2 z-20 sm:right-6 sm:top-4" data-testid={`${testId}-place`}>{segments}</div>;
  if (variant === "field") return segments;
  return (
    <div className="px-3 py-2">
      <p id="language-switch-label" className="mb-1.5 text-xs font-semibold text-slate-500">Язык</p>
      {segments}
      {refusal && <p role="alert" data-testid={`${testId}-refusal`} className="mt-1.5 text-xs font-medium text-red-600">{refusal}</p>}
    </div>
  );
}

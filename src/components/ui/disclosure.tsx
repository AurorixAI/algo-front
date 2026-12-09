"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/**
 * «Подробнее» with a chevron: the short thing stays in view, the rest opens under it (native `<details>`: works with the keyboard and on a phone).  A click inside does not reach the parent
 * (a card that is selected by a tap must not be selected by opening its details).  `ariaLabel` is the name for a reader of the screen when the visible word is shorter than the action
 * («Ученики» → «Ученики группы Математика 7»: the name always CONTAINS the visible word, WCAG 2.5.3); the state of the fold is always in `aria-expanded` of the summary.  On a phone the press zone is 44 px high; the negative margin gives the 12 px back, so the look does not change.
 */
export function Disclosure({ children, label = "Подробнее", ariaLabel, testId, className = "", size = "sm" }: { children: ReactNode; label?: string; ariaLabel?: string; testId?: string; className?: string; /** `md`: the word of the fold is 14 px (a fold that is the main thing a block offers: «Ученики» of the debts); `sm` (12 px) for the quiet «Подробнее». */ size?: "sm" | "md" }) {
  const [open, setOpen] = useState(false);
  return (
    <details className={`group/disclosure ${className}`} data-testid={testId} onClick={(event) => event.stopPropagation()} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary aria-label={ariaLabel} aria-expanded={open} className={`inline-flex min-h-8 max-sm:-my-1.5 max-sm:min-h-11 cursor-pointer list-none items-center gap-1 ${size === "md" ? "text-sm" : "text-xs"} font-medium text-primary-700 marker:hidden [&::-webkit-details-marker]:hidden`}>
        {label}
        {/* the chevron turns inside a box of its own size: a turning square is wider than itself for a moment and would widen the summary's scroll width (3 px at 45°) while it turns; the glyph stays inside the box */}
        <span aria-hidden="true" className="inline-flex shrink-0 overflow-hidden">
          <ChevronDown aria-hidden="true" className={`${size === "md" ? "h-4 w-4" : "h-3.5 w-3.5"} transition-transform group-open/disclosure:rotate-180`} />
        </span>
      </summary>
      <div className="pb-1 pt-0.5 text-xs leading-relaxed text-slate-600">{children}</div>
    </details>
  );
}

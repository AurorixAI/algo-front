"use client";

import { cn } from "@/lib/utils";

/**
 * An on / off switch: `role="switch"` with `aria-checked` (Space and Enter work on a native button; the arrows are not needed).  The track is 44 x 24 px inside a 44 px high press zone;
 * its NAME is the `aria-label` (or `aria-labelledby`) - the visible words stand beside it, in the row that owns it.  Colours: primary when on, slate when off (as the switch of the rules of lessons).
 */
export function Switch({ checked, onChange, ariaLabel, ariaLabelledBy, disabled = false, testId, className }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  disabled?: boolean;
  testId?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      disabled={disabled}
      data-testid={testId}
      onClick={() => onChange(!checked)}
      className={cn("inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 disabled:cursor-not-allowed disabled:opacity-60", className)}
    >
      <span aria-hidden="true" className={cn("relative block h-6 w-11 rounded-full transition-colors", checked ? "bg-primary-600" : "bg-slate-300")}>
        <span className={cn("absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform", checked && "translate-x-5")} />
      </span>
    </button>
  );
}

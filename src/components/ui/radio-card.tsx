"use client";

import type { ChangeEvent, ReactNode } from "react";
import { Radio } from "@/components/ui/radio";

/**
 * One option of a choice as a framed row: the round radio, the words and (optionally) a small line under them.  The same row for the level of a student and for the answers of a question;
 * a row is >= 44 px high and the whole row is the click target.  Put the rows into a `role="radiogroup"` with a label.
 */
export function RadioCard({ name, value, checked, onChange, children, hint, disabled, testId }: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  children: ReactNode;
  /** A smaller second line under the words. */
  hint?: ReactNode;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <label
      data-testid={testId}
      className={`flex min-h-11 items-center gap-3 rounded-xl border p-3 transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-500/40 ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"} ${
        checked ? "border-primary-500 bg-primary-50" : "border-slate-200 bg-white/50 hover:border-slate-300"
      }`}
    >
      <Radio name={name} value={value} checked={checked} onChange={onChange} disabled={disabled} />
      <span className="min-w-0 text-sm leading-5 text-slate-700 [overflow-wrap:anywhere]">
        {children}
        {hint && <small className="block text-xs leading-4 text-slate-600">{hint}</small>}
      </span>
    </label>
  );
}

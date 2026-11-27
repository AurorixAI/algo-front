"use client";

import { useCallback, useState } from "react";
import { isBasisRequired } from "@/lib/payroll-basis";
import type { PayrollErrorLike } from "@/lib/payroll";
import { PayrollBasisStep } from "./basis-step";

/**
 * PAYROLL-MONTH B1: the ONE place that knows what the centre without a basis looks like on a page of the payroll.  Every route of the payroll answers 409 `PAYROLL_BASIS_REQUIRED` until the owner chooses
 * what the centre pays for; the page then shows the step instead of its data (not an error).  A page calls `refused(cause)` in every handler that can meet that answer - `true`: it was that answer and
 * the page now draws {@link PayrollBasisGate}; `clear()` after the choice, then the page reads its data again.
 */
export function useBasisGate() {
  const [required, setRequired] = useState(false);
  const refused = useCallback((cause: unknown): boolean => {
    if (!isBasisRequired(cause as PayrollErrorLike)) return false;
    setRequired(true);
    return true;
  }, []);
  const clear = useCallback(() => setRequired(false), []);
  return { required, refused, clear };
}

/** The page of the payroll of a centre that has not chosen: the title and the step (frames N1 / N1m). */
export function PayrollBasisGate({ onChosen }: { onChosen: () => void }) {
  return (
    <div className="mx-auto w-full min-w-0 max-w-[1400px] space-y-5">
      <h1 className="text-xl font-bold text-slate-900 md:text-2xl">Зарплата</h1>
      <PayrollBasisStep onChosen={onChosen} />
    </div>
  );
}

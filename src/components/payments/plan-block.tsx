"use client";

import { AlertTriangle } from "lucide-react";
import { PLAN_LOADING_TEXT, type PlanView } from "@/lib/payment-plan";
import { PlanSplitRows } from "@/components/payments/plan-split";
import { PaymentRepeatedNote } from "./payment-repeated-note";

/** The student's part of «Что изменится» as a table (UX pack §5.1): «Погасит долг за сентябрь · 400 000 сум», «Останется долг · 800 000 сум» (strong), «из них за прошлые месяцы» (muted). */
export function PlanBlock({ plan, loading = false }: { plan: PlanView; loading?: boolean }) {
  return (
    <div className={`space-y-2 transition-opacity ${loading ? "opacity-60" : ""}`} data-testid="payment-plan">
      {plan.sentence && <p className="text-sm font-medium text-slate-900" data-testid="payment-plan-sentence">{plan.sentence}</p>}
      {plan.split && <PlanSplitRows split={plan.split} />}
      {plan.lessons && <p className="text-xs text-slate-600">{plan.lessons}</p>}
      {plan.priceAhead.length > 0 && (
        <div role="note" className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <p>{plan.priceAhead.join(" ")}</p>
        </div>
      )}
      {plan.repeated && <PaymentRepeatedNote text={plan.repeated} />}
      {plan.warnings.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-4 text-xs text-amber-900">
          {plan.warnings.map((message) => <li key={message}>{message}</li>)}
        </ul>
      )}
    </div>
  );
}

/** The rows of the table while the calculation is on its way: grey bars of the same size (no jump). */
export function PlanSkeleton() {
  return (
    <div role="status" aria-busy="true" data-testid="payment-plan-skeleton" className="space-y-1.5"><span className="sr-only">{PLAN_LOADING_TEXT}</span>
      <div className="h-3.5 w-3/4 animate-pulse rounded bg-slate-200" /><div className="h-3.5 w-2/3 animate-pulse rounded bg-slate-200" /><div className="h-3.5 w-1/2 animate-pulse rounded bg-slate-200" />
    </div>
  );
}
